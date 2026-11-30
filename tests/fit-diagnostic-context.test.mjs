import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnoseFit} from '../dist/home-flow.mjs';

test('diagnostic options keep explicit room area and other requirements, without mutating the brief', {timeout:120000}, async () => {
 const land={width:20,length:25,floors:1,streets:['s'],entries:['s']};
 const counts={bedrooms:2,majlis:1,baths:2,kitchens:1,halls:1,dining:0};
 const requirements={counts:{...counts},areas:{bedroom:900},prefs:{floors:1},extras:{},rules:[],sources:{bedroom:'said'}};
 const snapshot=structuredClone(requirements);
 const withoutArea=await diagnoseFit({land,counts,maxGrow:0});
 assert.ok(withoutArea.options.some(o=>o.ok), 'control finds an option without the extra constraint');
 const result=await diagnoseFit({land,counts,requirements,maxGrow:0});
 assert.ok(result.options.length);
 assert.ok(result.options.every(o=>!o.ok),'no option can silently drop the explicit 900 m² bedroom requirement');
 assert.deepEqual(requirements,snapshot);
});
