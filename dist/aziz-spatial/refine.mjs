import { refinementGeometry } from './revision.mjs';
import {architecturalCritic} from '../sharaa-v3/design-quality.mjs';
import {reviewDesign} from '../design-review.mjs';
import {scorePlan} from '../plan-score.mjs';
import {spatialExperience} from './experience.mjs';
import {verifyRequest} from '../rules.mjs';
import {solarSite} from '../geo-land.mjs';
import {reviewEvidenceCoverage,strategyMemory} from '../intelligence/causal-controls.mjs';
import {refinementRegression} from '../intelligence/refinement-regression.mjs';
function assessment(d,args){
  const critic=architecturalCritic(d.doc);
  const issues=critic.notes.filter(n=>n.status==='REVIEW_REQUIRED');
  const report=reviewDesign(d.doc,{requirements:args.requirements,land:args.land,entry:args.land.entries?.[0]});
  const mandatory=report.findings
    .filter(f=>f.severity==='mandatory' && f.state!=='verified');
  const ledger=verifyRequest(d.doc,args.requirements,{entry:args.land.entries?.[0] || 's'});
  const site=solarSite(args.land.geo || null);
  return {critic,issues,score:scorePlan(d.doc,{ledger,site:{lat:site.lat,north:site.north}}).total,
    mandatory:new Set(mandatory.map(f=>f.id+'|'+f.state)),coverage:reviewEvidenceCoverage(report)};
}
// Re-run the same search with a targeted candidate order. Never change requested
// room counts, score weights, exclusions, or acceptance gates to obtain a retry.
export function refineSpatial(result,args,generate) {
  const lead=result.designs[0];
  if(args.requirements?.tweaks?.spatial!==true || !lead?.spatialConcept) return result;
  let chosen=result;
  const attempts=[];
  // Exact input context; histories travel through the existing project session.
  const canonical=value=>Array.isArray(value)?value.map(canonical):value && typeof value==='object'
    ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
  const contextKey=JSON.stringify(canonical({land:args.land,requirements:args.requirements,counts:args.counts}));
  const records=(args.strategyRecords || []).filter(row=>row.contextKey===contextKey).slice(-256);
  const memory=focus=>strategyMemory(records,{contextKey,strategyId:focus});
  const seenGeometry = new Set([refinementGeometry(lead.doc)]);
  if(!args.blend && !args.prefer && !args.exclude?.length){
    let current=assessment(lead,args);
    const targets=[...new Set(current.issues.map(i=>i.area))].filter(t=>t==='proportion'||t==='hospitality').slice(0,2)
      .sort((a,b)=>memory(b).estimate-memory(a).estimate);
    for(const focus of targets){
      const started=performance.now();
      const requirements={...args.requirements,tweaks:{...args.requirements.tweaks,spatialFocus:focus}};
      let trial;
      try { trial=generate({...args,requirements}); }
      catch(error){
        if(!['VILLA_NO_FIT','VILLA_EXHAUSTED','VILLA_BUILD_FAILED'].includes(error.code)) throw error;
        attempts.push({focus,accepted:false,reason:error.code}); continue;
      }
      const d=trial.designs[0];
      if(!d || d.spatialConcept!==lead.spatialConcept){attempts.push({focus,accepted:false,reason:'no-distinct-concept'});continue;}
      const geometryBefore=refinementGeometry(chosen.designs[0].doc);
      const geometryAfter=refinementGeometry(d.doc);
      if(seenGeometry.has(geometryAfter)){attempts.push({focus,accepted:false,reason:'geometry-already-evaluated',geometryBefore,geometryAfter});continue;}
      seenGeometry.add(geometryAfter);
      const next=assessment(d,args);
      const regression=refinementRegression(current,next,JSON.stringify([args.land,args.requirements]));
      const improved=next.issues.filter(i=>i.area===focus).length<current.issues.filter(i=>i.area===focus).length;
      const accepted=regression.accepted && improved && next.issues.length<current.issues.length && next.score>=current.score &&
        [...next.mandatory].every(key=>current.mandatory.has(key)) &&
        (next.coverage.coverage ?? 0)>=(current.coverage.coverage ?? 0) &&
        !(current.coverage.mandatoryStatus==='PASS' && next.coverage.mandatoryStatus!=='PASS');
      const evidence=[{geometryBefore,geometryAfter,regression,scoreBefore:current.score,scoreAfter:next.score}];
      const record={contextKey,strategyId:focus,elapsedMs:performance.now()-started,
        outcome:accepted?'IMPROVED':regression.status==='INCOMPLETE'?'UNKNOWN':'NO_GAIN',evidence};
      // Re-running the same transformation is not an independent observation.
      if(!records.some(row=>row.strategyId===focus && row.evidence?.[0]?.geometryBefore===geometryBefore && row.evidence?.[0]?.geometryAfter===geometryAfter)) records.push(record);
      attempts.push({focus,accepted,regression,strategyEstimate:memory(focus),geometryBefore,geometryAfter,mandatoryUnverified:[...next.mandatory],
        evidenceCoverageBefore:current.coverage.coverage,evidenceCoverageAfter:next.coverage.coverage,
        mandatoryEvidenceStatusBefore:current.coverage.mandatoryStatus,mandatoryEvidenceStatusAfter:next.coverage.mandatoryStatus,
        criticBefore:current.issues.length,criticAfter:next.issues.length,scoreBefore:current.score,scoreAfter:next.score});
      if(accepted){current=next;chosen=trial;}
    }
  }
  for(const d of chosen.designs.filter(d=>d.spatialConcept)){
    d.experience=spatialExperience(d.doc);
    if(d.experience.note)d.notes.push(d.experience.note);
  }
  return {...chosen,search:{...chosen.search,improvementAttempts:attempts,strategyRecords:records.slice(-256)}};
}
