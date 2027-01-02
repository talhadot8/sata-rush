# SaTa Rush handling notes

How the car drives, how the model works and what to change when you tune it. All cars share one setup, in `resources/app/game/js/setup.js`, and today they all drive the same. A car can change any of its values for itself, see [A car with its own values](#a-car-with-its-own-values).

## Driving

- W or ↑ accelerates, A/D or ←/→ steer. Steering builds up while you hold the key. A tap is a nudge, more so at speed.
- S or ↓ is the strong brake. Hold it after the car has stopped to reverse.
- Space is the handbrake. It locks the rear wheels, nothing more. To stop, use S: Space alone stops worse and can spin the car.
- R resets, C changes the camera, P pauses. The pause screen has the sensitivity and turning radius sliders.

**Drifting is up to you.** The car never countersteers, holds an angle or saves a slide by itself.

1. **Throw it.** Throttle on, steer into the corner, then pull Space. The longer you pull, the further the tail goes: about 10 degrees for a tap, 25 for a third of a second, over 50 for half a second.
2. **Catch it.** Let go of Space and steer the other way straight away. With your hands off the keys, the slide grows into a spin.
3. **Hold it.** Tap the countersteer key instead of holding it. Too little and the tail keeps going, too much and the car snaps to the other side. The throttle keeps the rear loose and the speed up.
4. **Link it.** To swing into a drift the other way, hold the countersteer key through the middle, keep the throttle on and catch the new slide with the other key.
5. **End it.** Lift off the throttle: the rear tyres bite and the car straightens in about half a second, a second from a tight slide. Countersteering or S gets you there too.

**When to use it.** In tight corners a good slide is about as quick as gripping. In fast bends gripping is faster.

## Measured

| | |
|---|---|
| 0 to 100, 0 to 200 km/h | 2.5 s, 7.6 s |
| Top speed | 319 km/h |
| 100 to 0, 200 to 0 km/h with S | 19 m, 75 m (about 2 g, stronger than a real car) |
| Cornering at 50, 80, 120, 200, 260 km/h | 1.7, 2.0, 2.2, 2.9, 3.4 g (a road car does 1.0 to 1.5) |
| Body roll at the limit, dive, squat | 1.9 to 3.1°, 2.0°, 1.3° |
| Nose starts turning after a key press | about 0.06 s |
| Drivers with human reactions who can hold a drift by hand | more than 8 out of 10 |

## How it works

The simulation runs 480 times a second, whatever the display does. Each step:

1. **Tyres** (`tyre.js`). Each of the four tyres has its own slip, load and force. Force rises with slip to a peak at about 7.5 degrees, then drops a little. Driving, braking and cornering share that one peak. A tyre that slides fast gets hot and loses more. Grip is above that of a real car and grows with speed, as in Need for Speed and Burnout. In a slide the rear tyres give up part of it and the front ones keep it, so the car still turns.
2. **Engine and gearbox** (`drivetrain.js`). The engine has a torque curve and revs of its own. A clutch and a seven speed automatic connect it to the rear wheels through a limited-slip differential. Traction control keeps the grip in a corner and lets go in a slide, so the throttle can hold it.
3. **Brakes.** Part of the foot brake acts on the wheels, where ABS holds each one near its best slip. The larger part slows the car directly, so the tyres stay free to steer. The handbrake has no ABS.
4. **Body** (`suspension.js`, `road.js`). The body sits on four springs and dampers with anti-roll bars. It rises, dives and rolls, and that decides how much load each tyre carries. Kerbs, the rough shoulder, small bumps and crests all push on it.
5. **Steering** (`steering.js`). The hands turn a wheel with weight: they ease in and settle, move slower the harder the car corners, and move fastest to the other side. Let go and the tyres pull the wheel straight. The angle is limited to what the tyres can use at that speed. In a slide there is more room to steer against it, and only the driver does. While the tyres grip, the wheels centre themselves by 1 to 2 degrees.

There is no drift mode. A slide is what happens when the rear tyres pass their peak. One helper calms the nose when it turns faster than the car travels. It works harder in a slide, so there is time to react, and not at all while the handbrake is pulled.

Keep the same version on all LAN machines.

## Tuning

Edit `setup.js`, then restart the game. Change one value at a time, by about 5%.

| You want | Change |
|---|---|
| More slide | `tyre.rearGrip` down (1.9 to 1.86). Or `suspension.rearBar` up |
| Less slide | `tyre.rearGrip` up |
| Slides from the throttle alone | `traction.slip` up to 0.1, `traction.slow` and `traction.fast` up to allow it at higher speed |
| More slide when you lift | `traction.overrun` up, or `cgHeight` up |
| The car pulls itself straight sooner when you lift | `slide.rearBite` up |
| Slides that are easier to hold | `assist.slideDamping` up. Down makes them wilder |
| A stronger or softer catch | `steering.catch` up or down |
| Faster slides | `slide.rearLoss` down, `slide.keep` up. In quick bends `tyre.hotLoss` down |
| More grip everywhere | `tyre.frontGrip`, `tyre.rearGrip` and `steering.corner` up together, by the same share |
| More grip only at speed | `tyre.speedGrip` up |
| Quicker steering | `steering.turnIn` and `steering.turnInFast` up |
| A heavier wheel in corners | `steering.weight` up |
| The wheel straightens sooner | `steering.release` and `steering.releaseLoaded` up |
| Sharper response to a tap | `steering.soft` and `steering.softFast` down |
| Calmer at high speed | `assist.dampingFast` up |
| Heavier | `inertia` up (slower to turn in), `suspension.frontSpring` and `rearSpring` down (more lean and dive) |
| The brake ends a slide sooner | `assist.brakeHelp` up |
| Stronger or weaker brakes | `brakes.body` up or down. `brakes.front` and `brakes.rear` take grip away from the steering |
| Harder launch | `traction.launch` changes the wheelspin, `tyre.driveGrip` the grip |
| Faster or slower rivals | `skill` in `physics.js`, cornering speed `g` in `setMap` in `track.js` |

### A car with its own values

The cars are listed in `resources/app/game/js/cars.js`. Give a car a `drive` with only what differs from `setup.js`, under the same names:

```js
formula:{name:'F2 single-seater',paint:0x8491a8,drive:{
  mass:800,downforce:2.4,
  tyre:{frontGrip:1.9,rearGrip:2.05},
  gearbox:{speeds:[90,130,170,215,260,300,335]}
}},
```

- Other cars do not notice. A misspelt name stops with an error that names it.
- Top speed comes from the power, `drag` and the last gear in `gearbox.speeds`. Acceleration comes from `engine.torque`, `mass` and the other gears.
- When you change `mass`, change `inertia`, `pitchInertia`, `rollInertia` and the springs by about the same share.
- `hz`, `substeps` and `rivals` belong to the game, `radius` to the slider on the pause screen. The computer's cars always drive on the shared values.

**To add a car,** put its model in `resources/app/game/assets` and add one line to `cars.js`: `comet:{name:'Comet',model:'car-comet'},`. Name its author in `index.html` and in `assets/car-models-LICENSE.txt`. The model is a binary glTF file (GLB) inside a text file: `{"format":"glb","base64":"..."}`.

- Metres, nose towards +Z, left side towards +X, tyres on y = 0, wheels near z = 1.485 and -1.315. Keep it below 70,000 triangles and 2 MB, without textures.
- Objects: `body`, `wheelFL`, `wheelFR`, `wheelRL` and `wheelRR`, and if you like `hubFL` to `hubRR` for parts that steer but do not spin. Wheels and hubs have their origin in the middle of the wheel and stand in their place.
- `outline` in its line of `cars.js` is the car from above, as `[metres ahead of the centre of gravity, half width]` from nose to tail. It is what hits fences and cars. Without one the car has the size of the Concept GT.
- The materials `Body` and `Paint 2` take the two paint colours. `Glass` and `Tireside` also come from `car.js`. Any other material keeps its own colour. Give it the extra `{"light":"brake"}` or `{"light":"head"}` and it lights up.

### Fences and hits

`collision.js` treats the car's whole outline and the steel rail as solid. A spot that touches is moved out and stopped there, so the car slides along and turns by itself. The `contact` group in `setup.js` sets how that feels:

- `fenceFriction`: higher costs more speed in a scrape, and the nose digs in from a smaller angle.
- `fenceBounce`, `carBounce`: how much of the hit comes back.
- `inertia`: higher, and a hit turns the car less.
- `noseTurn`: with the throttle on, steering drags a nose that stands against a fence along it. 0 switches that off, and then only reverse gets you away from a head-on stop.

Track grip: Glacier Ring 0.84, Harbour Lights 0.94, Frostwood 0.87, others 1. Off the road it is multiplied by 0.6.

## Chase camera

`chase.js` follows the direction of travel, so a slide shows the side of the car. It drops back under power, closes in under braking and leans a little with the body. Kerbs, the shoulder and high speed shake it along smooth waves. The path is the same at 30, 60 and 144 fps.

## Checks

From the `windows` folder, with Node 24 or newer, `npm test` runs all of these:

- `QA/handling.mjs`: the figures above, wheel loads, slides from each cause, recovery, standing still, display rates.
- `QA/corners.mjs`: grip against slide through eight corners.
- `QA/cars.mjs`: every value of a car counts for that car and no other, and the shared setup drives as recorded. After a change in `setup.js`, run it with `record` and paste the new numbers.
- `QA/laps.mjs`: a keyboard driver on all maps alone and against the rivals, then random keys.
- `QA/layouts.mjs`: every circuit has smooth and varied corners, gentle slopes and room between its parts.
- `QA/motion.mjs`: body movement, marks and camera.
- `QA/contact.mjs`: fences and cars are solid. No car gets into a fence on any circuit, gets stuck there or gains speed from a hit, and reverse works on slopes.

The test drivers press keys, see the world 0.2 s late and hold a key for at least 0.09 s. Sound, webcam control and real LAN machines need checking by hand.
