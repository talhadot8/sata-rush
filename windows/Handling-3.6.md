# SaTa Rush handling notes

How the car drives, how the model works and what to change when you tune it. All four cars share one setup. The code is in `resources/app/game/js`: `physics.js` (car), `states.js` (grip and drift), `controls.js` (keys) and `chase.js` (camera).

## Driving

- W or ↑ accelerates, A/D or ←/→ steer. Steering builds up while you hold the key and builds more slowly at speed.
- S or ↓ is the strong brake. Hold it after the car has stopped to reverse.
- Space is the handbrake. It locks the rear wheels. In a straight line it is the weaker brake.
- To slide, tap S or Space while you hold a steering key. Keep the throttle and the steering key down to hold the slide. Let go of the steering key or steer the other way to straighten up. Lifting the throttle also ends it.
- Holding S in a corner only brakes. A tap longer than 0.3 s does not start a slide.
- Both brakes let go when you release the key.
- R resets, C changes the camera, P pauses. The pause screen has the sensitivity and turning radius sliders.

## Measured

| | S | Space |
|---|---|---|
| 100 to 0 km/h | 2.0 s, 28 m | 3.6 s, 49 m |
| 200 to 0 km/h | 3.7 s, 96 m | 6.7 s, 177 m |
| 300 to 0 km/h | 5.0 s, 188 m | 9.2 s, 351 m |

| Slide from | Angle held | Speed after 3 s |
|---|---|---|
| 60 km/h | 30° | 65 km/h |
| 120 km/h | 28° | 125 km/h |
| 200 km/h | 22° | 175 km/h |
| 260 km/h | 20° | 218 km/h |

0 to 100 km/h takes 2.6 s and top speed is 316 km/h.

## How it works

There is one car model for throttle, brakes, handbrake and reverse. Each step:

1. The pedals and the steering wheel move towards what the driver asks, at a limited rate.
2. Load moves between the axles with acceleration. Downforce adds load at speed.
3. Each axle has one friction budget, shared between braking or driving and cornering. A locked tyre just slides against the travel.
4. The tyre forces move and turn the car. Below 9 m/s it blends into rolling around the rear axle, so parking turns follow the radius slider.

The car is always in one of two states:

- **Grip.** The steering key sets the front wheel angle, limited so the tyres are not pushed far past their best angle. Extra damping acts when the nose turns faster than the car travels, which stops snaps without resisting a steady corner.
- **Drift.** Starts on a brake tap or handbrake pull with enough steering, above 40 km/h. Rear grip drops and builds up more gently. The steering key and throttle set the slide angle, and the front wheels countersteer by themselves to hold it. Ends when the slide and the steering are both nearly gone, below 29 km/h, or on a hard hit.

Nothing sets the car's heading or scales its speed. All turning comes from tyre forces and damping.

Physics runs at 120 Hz with two substeps, whatever the display does. Keep the same settings on all LAN machines.

## Chase camera

`chase.js` decides where the camera looks and how far back it sits. It follows the direction of travel, so a slide shows the side of the car. It drops back up to 1.1 m under power and closes in up to 1.5 m under braking. It glances slightly into the corner with the steering and never turns because of the track ahead. The path is the same at 30, 60 and 144 fps. The bumper view turns with the car.

## Tuning

Edit `VEHICLE` at the top of `physics.js`, then restart the game. Angles are radians, speeds m/s, forces newtons.

| To change | Values |
|---|---|
| Brake strength | `brakeForce`, `brakeSpeedForce` (extra per m/s), `lockedGrip` (handbrake) |
| How fast the steering builds up | `steerTime` (slow), `steerTimeFast` (fast), `centreTime` |
| Cornering at speed | `turnAccelFast`, `steerReserveFast`. Lower is calmer |
| Grip | `lateral`, `rearGrip`, `loadSensitivity` (how much braking shifts grip forward) |
| Yaw stability | `slideDamping`, `brakeYawDamping` |
| When a slide starts | `drift.longestTap`, `drift.entrySteer`, `drift.entrySpeed`, `drift.kick` |
| Slide angle | `drift.slowAngle`, `drift.fastAngle`, `drift.handbrakeAngle` |
| How fast the tail swings out and back | `drift.swingOut`, `drift.swingBack`, `drift.leanOut` |
| Speed kept in a slide | `drift.powerFloor` up, `drift.rearGrip` down. `rearGrip` must stay low enough for the front wheels to hold the slide |

Track grip: Alpine 0.84, Quay 0.94, Frostbite 0.87, others 1. Off the road it is multiplied by 0.53.

## Checks

From the `windows` folder, with Node 24 or newer:

    node --import ./QA/load.mjs QA/handling.mjs
    node --import ./QA/load.mjs QA/motion.mjs
    node QA/lan.mjs

`handling.mjs` covers brakes, steering, slides in both directions, display rates from 15 to 240 fps, and two keyboard drivers that lap every map against the rivals. `motion.mjs` covers the camera, body movement and wall contact. `QA/browser_check.py` is optional and needs Python Playwright. Webcam recognition and real LAN devices still need testing by hand.
