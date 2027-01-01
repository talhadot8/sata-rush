# SaTa Rush handling notes

How the car drives, how the model works and what to change when you tune it. All four cars share one setup. Every value you would tune is in `resources/app/game/js/setup.js`.

## Driving

- W or ↑ accelerates, A/D or ←/→ steer. Steering builds up while you hold the key. A tap is a nudge, more so at speed.
- S or ↓ is the strong brake. Hold it after the car has stopped to reverse.
- Space is the handbrake. It locks the rear wheels.
- R resets, C changes the camera, P pauses. The pause screen has the sensitivity and turning radius sliders.

**Starting a slide.** Turn in, then do one of these: pull the handbrake for a moment, brake or lift the throttle as you turn, or floor it in first or second gear. Above about 110 km/h only the handbrake and the brakes get the tail out.

**Holding it.** Keep the steering key and the throttle down. More throttle widens the slide, lifting tightens it and brings the grip back. Let go of the steering key and the car straightens within about a second. Steering the other way is quicker.

**When to use it.** In hairpins a slide is faster than gripping. In ordinary 90 degree corners it costs 0.1 to 0.3 s. In fast bends it costs time and speed.

## Measured

| | |
|---|---|
| 0 to 100, 0 to 200 km/h | 2.8 s, 8.0 s |
| Top speed | 318 km/h |
| 100 to 0, 200 to 0 km/h with S | 31 m, 114 m |
| Cornering at 50, 80, 120, 200 km/h | 1.2, 1.3, 1.4, 1.5 g |
| Body roll at the limit, dive, squat | 2.4 to 2.9°, 1.8°, 1.7° |
| Nose starts turning after a key press | about 0.09 s |
| Slide held by the throttle at 60 to 110 km/h | about 30° |

## How it works

The simulation runs 480 times a second, whatever the display does. Each step:

1. **Tyres** (`tyre.js`). Each of the four tyres has its own slip, load and force. Force rises with slip to a peak at about 7.5 degrees, then drops a little. Driving, braking and cornering share that one peak. A tyre that slides fast gets hot and loses more.
2. **Engine and gearbox** (`drivetrain.js`). The engine has a torque curve and revs of its own. A clutch and a seven speed automatic connect it to the rear wheels through a limited-slip differential. Light traction control stops the wheels running away, and lets go more at low speed and in a slide.
3. **Brakes.** ABS holds each wheel near its best slip. The handbrake has no ABS.
4. **Body** (`suspension.js`, `road.js`). The body sits on four springs and dampers with anti-roll bars. It rises, dives and rolls, and that decides how much load each tyre carries. Kerbs, the rough shoulder, small bumps and crests all push on it.
5. **Steering** (`steering.js`). The angle is limited to what the tyres can use at that speed. In a slide the front wheels follow the direction of travel by themselves, as caster does on a real car.

There is no drift mode. A slide is what happens when the rear tyres pass their peak. Two small helpers work on the car: one calms the nose when it turns faster than the car travels, one pushes back when the slide passes 34 degrees.

Keep the same version on all LAN machines.

## Tuning

Edit `setup.js`, then restart the game. Change one value at a time, by about 5%.

| You want | Change |
|---|---|
| More slide | `tyre.rearGrip` down (1.52 to 1.49). Or `suspension.rearBar` up |
| Less slide | `tyre.rearGrip` up |
| More slide from the throttle | `traction.slip` up, or `traction.slow` and `traction.fast` up to allow it at higher speed |
| More slide when you lift | `traction.overrun` up, or `cgHeight` up |
| Wider slides | `assist.easeFrom` and `assist.easeTo` up, `steering.caster` down a little |
| Faster slides in quick bends | `tyre.hotLoss` down |
| More grip everywhere | `tyre.frontGrip` and `tyre.rearGrip` up together |
| More grip only at speed | `downforce` up |
| Quicker steering | `steering.time` and `steering.timeFast` down |
| Sharper response to a tap | `steering.soft` and `steering.softFast` down |
| Calmer at high speed | `assist.dampingFast` up |
| Heavier | `inertia` up (slower to turn in), `suspension.frontSpring` and `rearSpring` down (more lean and dive) |
| Stronger brakes | `brakes.front` up. Raise `brakes.rear` too far and the tail steps out |
| Harder launch | `traction.launch` changes the wheelspin, `tyre.driveGrip` the grip |
| Faster or slower rivals | `skill` in `physics.js`, cornering speed `g` in `setMap` in `track.js` |

Track grip: Alpine 0.84, Quay 0.94, Frostbite 0.87, others 1. Off the road it is multiplied by 0.6.

## Chase camera

`chase.js` follows the direction of travel, so a slide shows the side of the car. It drops back under power, closes in under braking and leans a little with the body. Kerbs, the shoulder and high speed shake it along smooth waves. The path is the same at 30, 60 and 144 fps.

## Checks

From the `windows` folder, with Node 24 or newer, `npm test` runs all of these:

- `QA/handling.mjs`: the figures above, wheel loads, slides from each cause, recovery, standing still, display rates.
- `QA/corners.mjs`: grip against slide through eight corners.
- `QA/laps.mjs`: a keyboard driver on all 11 maps alone and against the rivals, then random keys.
- `QA/motion.mjs`: body movement, marks, barrier contact and camera.

The test drivers press keys, see the world 0.2 s late and hold a key for at least 0.09 s. Sound, webcam control and real LAN machines need checking by hand.
