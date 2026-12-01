// Design-only scenario; never a municipal permission. Default leaves native rules intact.
export function scenarioSetbacks(land, native) {
 const input=land?.setbackScenario;
 if(input===undefined) return native;
 if(!input || input.mode!=='EXPLORATORY' || !input.sides || !Object.keys(input.sides).length) throw Error('SETBACK_SCENARIO_INVALID');
 const sides={...native};
 for(const [side,value] of Object.entries(input.sides)) {
  if(!Object.hasOwn(native,side)||typeof value!=='number'||!Number.isFinite(value)||value<0) throw Error('SETBACK_SIDE_INVALID');
  sides[side]=value;
 }
 return sides;
}
