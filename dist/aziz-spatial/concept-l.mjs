// Compatibility entry point for the original isolated experiment.
import {searchSpatial} from './search.mjs';
import {L_PARAMS} from './parameters.mjs';
export {L_PARAMS};
export function lConcept(program,W,D,kit,options={}) {
  return searchSpatial(program,W,D,kit,{...options,shape:'L'}).candidates;
}
export default {lConcept,L_PARAMS};
