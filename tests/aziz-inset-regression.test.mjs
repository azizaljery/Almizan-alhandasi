import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildBrief} from '../dist/shara/brief-engine.mjs';
import {generateVillaTwoFloors,clearVillaPools} from '../dist/villa-layout.mjs';
import {analyzeDoc} from '../dist/draw/digest.mjs';
import {azizReviewLevels} from '../dist/integration/aziz-levels.mjs';
import {isValidPolygon} from '../dist/integration/aziz/geometry.js';

test('the two narrow-plot plans have valid clear room boundaries at staggered wall junctions', () => {
  const cases=JSON.parse(readFileSync(new URL('./fixtures/qa-cases.json',import.meta.url),'utf8')).cases;
  for (const id of ['n12.5x25-f2-b4m','n12.5x30-f2-b4m']) {
    const {land,text}=cases.find(c=>c.id===id), brief=buildBrief(text,{land});
    const counts={...brief.counts,dining:0};
    const requirements={...brief.requirements,counts:{...counts},prefs:{...brief.requirements.prefs},rules:brief.requirements.rules.filter(r=>r.a!=='dining'&&r.b!=='dining'),tweaks:{...brief.requirements.tweaks,spatial:true,engine:'legacy'}};
    delete requirements.prefs.shape;
    clearVillaPools();
    const doc=generateVillaTwoFloors({land,counts,requirements,keep:3}).designs[0].doc;
    const rooms=analyzeDoc(doc).levels[0].rooms;
    for (const name of ['غرفة الخادمة','خزانة ملابس']) {
      const room=rooms.find(r=>r.name===name);
      assert.ok(room, `${id}: ${name}`);
      assert.ok(isValidPolygon({points:room.net}), `${id}: ${name}`);
    }
    assert.ok(!azizReviewLevels(doc).levels[0].violations.some(v=>v.code==='INVALID_SCHEMA'));
  }
});
