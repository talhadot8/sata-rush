// Shared by the game and the test drive. These offsets affect the body only.
export const EDGE_BLUR = .13;
export function bodyMotion(p, seconds) {
  const kmh = Math.hypot(p.u,p.v)*3.6;
  const gain = Math.sqrt(Math.min(1,Math.max(0,(kmh-200)/48)));
  const phase = seconds*2*Math.PI;
  // A short, damped suspension response keyed only to barrier impacts.
  const age = p.wallAge;
  const lift = age < .5 ? p.wallPulse*Math.sin(23*age)*Math.exp(-9*age) : 0;
  return {
    bob: gain*(.014*Math.sin(9*phase)+.005*Math.sin(13*phase+.8))+.056*lift,
    roll: gain*.009*Math.sin(7*phase+.35)-p.wallSide*.044*lift,
    pitch: gain*.0028*Math.sin(11*phase+1.3)+.005*lift
  };
}
