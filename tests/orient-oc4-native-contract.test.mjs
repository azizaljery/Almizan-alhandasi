// Requires the original repository's completion03.mjs; deliberately not copied into kit.
import test from 'node:test';import assert from 'node:assert/strict';import {compareAxes} from '../scripts/lib/completion03.mjs';import {compareDetailed,measure} from '../scripts/lib/oc4-core.mjs';
const p=[{id:'route',direction:'min',unit:'m',tolerance:0}],m=(v,u='m')=>measure('route',u,v,{native:true});
test('native regression blocks',()=>assert.equal(compareDetailed([m(4)],[m(5)],p,compareAxes).rows[0].verdict,'REGRESSION'));
test('native unknown blocks',()=>assert.equal(compareDetailed([m(4)],[m(null)],p,compareAxes).rows[0].verdict,'UNKNOWN'));
test('native units mismatch blocks',()=>assert.equal(compareDetailed([m(4)],[m(4,'cm')],p,compareAxes).rows[0].verdict,'UNKNOWN'));
test('empty policy rejected',()=>assert.throws(()=>compareDetailed([],[],[],compareAxes)));
