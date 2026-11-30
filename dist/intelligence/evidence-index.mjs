// Adapted from owner-supplied ALMIZAN Intelligence Kit V0.1.
// Experimental evidence aggregation; never modifies Mizan Score.
const finite = x => typeof x === "number" && Number.isFinite(x);
const unit = x => finite(x) && x >= 0 && x <= 1;
const requireThat = (ok, message) => { if (!ok) throw new TypeError(message); };
export function evidenceIndex(fields,weights){const keys=Object.keys(weights);requireThat(keys.length>0&&keys.every(k=>finite(weights[k])&&weights[k]>0),'invalid weights');let total=0,known=0,sum=0;const missing=[];for(const k of keys){const w=weights[k];total+=w;const f=fields[k];if(f?.verified===true&&unit(f.value)&&Array.isArray(f.evidence)&&f.evidence.length){known+=w;sum+=w*f.value;}else missing.push(k);}return {score:known===total?100*sum/total:null,partialScore:known?100*sum/known:null,coverage:known/total,missing,status:known===total?'MEASURED':'NOT_FULLY_EVALUATED'};}
export const usabilityWeights=Object.freeze({furnitureFit:3,doorClearance:2,walkability:3,functionalClearance:2});

export const usability = fields => evidenceIndex(fields, usabilityWeights);
