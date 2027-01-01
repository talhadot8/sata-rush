# SaTa Rush 3.6 driving notes

The Windows game uses JavaScript modules, Three.js r187 and WebGL 2 inside Electron 45.8.2 (Chromium 156.0.8078.159). The executable still carries an older Windows file-resource version. The app version is in resources/app/package.json. The four cars share the same handling settings. The chat preview uses the same player, inputs, clock, contact solver and tracks with a lighter renderer.

## First drive

Accelerate with W or ↑. Steer with A/D or ←/→. Hold S or ↓ to brake. Once the car reaches zero, holding it for another 0.18 s engages reverse. W brakes out of reverse before moving forward. Simultaneous W and S brakes.

At about 85 km/h, press Space with a steering key for about 0.3–0.4 s. Release Space while holding W or ↑. Keep steering for the bend. Briefly steer the other way to reduce the heading change if the rear comes around too far. Release the steering key as the car lines up with the road. The DRIFT lamp measures rear slip and the difference between heading and travel. Space on its own gives a straight stop. A straight tap with no accelerator stays engaged until the driver takes over.

R resets the car. C cycles cameras. P or Escape pauses. B toggles speed blur. M toggles sound. The Windows pause screen also has the turning radius and sensitivity controls. Keyboard sensitivity starts at 75 for a new profile. Saved choices carry over. A lower radius gives a tighter low-speed turn. Actual high-speed turning depends on load, speed and available grip.

## What changed

| File under resources/app | Repair |
|---|---|
| game/js/physics.js | Removed the forced yaw and sideslip targets, timed velocity scaling and wall heading snap. Added one settings block, an axle force model, gear-safe low-speed motion, fixed steps, interpolation, collision progress correction, wheel angles and a bounded trail buffer. |
| game/js/controls.js | Replaced the old brake latch with shared continuous key state, independent aliases, tap retention, opposing-input priority and reverse timing. |
| game/js/main.js | Connected keyboard, touch and webcam controls to the same simulation. Centralized blur and pause cleanup, fixed countdown timing, added the radius control, improved camera following and used measured slip for the HUD. |
| game/js/car.js | Inner and outer front wheels steer independently. Player wheel rotation integrates tire speed and slip. |
| game/js/smoke.js | Kept the existing instanced smoke. Added a single bounded mesh for paired rubber marks. |
| game/index.html and package.json | Added the pause adjustment and updated the version and control hint. |

README.txt and QA are in the extracted folder. The maps, car assets, garage, paints, local server, networking protocol, webcam recognition, sound and existing speed blur remain in place. The backup is the separate 3.5 build. Extract to a fresh folder to keep that version available.

## How it works

In 3.5, Space plus steering took a separate path that set yaw rate and drove sideslip toward 0.031 radians. This limited the slide to about 1.8 degrees and bypassed the axle forces. Two steering ramps and frame-dependent tap handling affected response. Reverse could engage at positive speed. The physics substep duration changed with the display rate.

The new wheelbase is the sum of distances from the body origin to the measured wheel centres. At low speed, rear-axle radius R = L / tan(δ), yaw rate = u / R, and the centre of mass has lateral speed from rotation around that rear axle. The inner and outer front wheels follow different arcs. At speed the front and rear slip angles drive nonlinear lateral forces. Each axle limits its longitudinal and lateral force through a friction ellipse. A brake pull while turning reduces rear cornering capacity. The yaw moment comes from the axle forces and dissipative damping. The velocity vector is resolved back into the new body frame after each step. As grip returns, counter-steering changes the front force and yaw moment.

This is a calibrated arcade model. Longitudinal slip is estimated from force demand and locking. There is no per-wheel suspension, tire temperature, independent wheel inertia or measured tire data. The grip figures are deliberately high to suit these circuits. Straight-line Space braking requests the force needed to reach zero in 1.8 s from 100 km/h. A finite tire force limit, cornering and road surface affect the actual time. Slower stops can finish sooner and faster entries take longer. The game no longer forces velocity to zero at a deadline.

## Tuning

Edit VEHICLE at the top of resources/app/game/js/physics.js, then relaunch. Keep identical settings on all LAN machines. The pause slider overrides the default low-speed radius. Dimensions and inertia use the existing model and 3.5 values. Grip, tire response and damping are gameplay calibrations.

| Group | Values |
|---|---|
| Chassis | 1,500 kg, 2,300 kg·m² yaw inertia, CG height 0.46 m, front/rear arms 1.485/1.315 m, wheelbase 2.80 m, front track 1.952 m, wheel radius 0.384 m, gravity 9.81 m/s² |
| Steering | Radius 3.4 m, range 3.1–6.0 m, equivalent maximum 39.47° by default and 42.09° at tightest. At sensitivity 50, 0.150 s to full lock and 0.115 s to centre. Sensitivity 1–100 scales response from 0.35× to 6.4×. Default 75 gives 1.95×. |
| Speed response | Low-speed geometry to 4 m/s, full dynamic model at 9 m/s, reverse stays geometric. Steering envelope uses 21 m/s² and 0.12 rad reserve. |
| Drive | 17,250 N maximum drive, 560 kW, forward governor 88 m/s (316.8 km/h), reverse 7,500 N and 7 m/s (25.2 km/h). Throttle rise/fall 5/10 per second. Minimum turn throttle factor 0.97 to 0.39 between 22 and 28 m/s. |
| Resistance | Engine coast 1.4 m/s², rolling resistance 180 N, aerodynamic drag 0.78 × speed squared in newtons with speed in m/s. |
| Brakes | Service 15,750 N, rise 10 per second, reverse delay 0.18 s. Space target 1.80 s, rise 25 per second, minimum requested deceleration 8 m/s², peak straight force 29,724 N on standard asphalt, 24% cornering reserve. |
| Tires | Longitudinal/lateral factors 2.02/2.15, front/rear grip multipliers 1/1.09, load weighting 0.36, dimensionless slip stiffness 12 and lateral stiffness factors 13/16 per radian. Alpine 0.84, Quay 0.94, Frostbite 0.87, other tracks 1.0. Shoulder multiplier 0.53. |
| Drift | Starts above 5 m/s with full effect by 12 m/s. Peak rear lock fraction 0.88, full grip recovery in up to 0.16 s. Brake redistribution reduces front/rear demand by up to 92%/50% during initiation. Full effect through 0.45 s then fades by 1.10 s. Lock modulation 0.05–0.19 rad. |
| Damping | Base yaw damping 1.1 per second. Braking adds up to 2 per second per brake input. Slip damping adds up to 5 + 0.12 × speed per second. |
| Timing | 120 Hz control and race updates, two 1/240 s tire and collision substeps, rendered pose interpolation. Catch-up limited to 0.25 s per frame after a stall. 256 paired skid segments and 128 pooled smoke particles. |

## Validation and limits

The supplied QA scripts exercise the actual modules. Results from this build are in QA. Run the following from the extracted directory in Node 24 or newer to repeat the numerical and loopback tests.

    node --import ./QA/load.mjs QA/handling.mjs
    node QA/lan.mjs

The optional QA/browser_check.py uses Python Playwright with Chromium, the local server, and Node. It sends keyboard events, checks UI state, renders sample frames and manually advances the simulation for deterministic tests. It writes two screenshots into QA. Set CHROMIUM to a browser executable if needed.

The scripted tests cover 15, 20, 30, 60, 90, 120, 144 and 240 simulated render frames per second. Simulation timing is separate from how many frames a graphics card can draw. The LAN test runs clients on one computer. The thumb test feeds a synthetic gesture to the controller. Native Windows launch, physical webcam recognition, separate LAN devices, internet rooms and real GPU frame rates still require hardware testing.

## References consulted

- [Three.js Timer](https://threejs.org/docs/pages/Timer.html) and [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) for timing, visibility and animation loop integration.
- [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model) and [MDN physical keyboard codes](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/code) for the renderer and input path.
- [MathWorks vehicle body](https://www.mathworks.com/help/vdynblks/ref/vehiclebody3dof.html) and [steering geometry](https://www.mathworks.com/help/vdynblks/ref/kinematicsteering.html) for body forces, yaw and Ackermann geometry.
- [Project Chrono tire models](https://api.projectchrono.org/wheeled_tire.html) and [Cannon-es RaycastVehicle](https://github.com/pmndrs/cannon-es/blob/master/src/objects/RaycastVehicle.ts) for combined slip and limiting force demands. Chrono is BSD-3-Clause and Cannon-es is MIT. The lighter axle approach fits the track-height solver and avoids a full raycast suspension engine.
- [Stanford Dynamic Design Lab](https://ddl.stanford.edu/publications/thesis/dynamics-and-control-drifting-automobiles) for rear saturation and [Glenn Fiedler](https://gafferongames.com/post/fix_your_timestep/) for fixed simulation with interpolated rendering.

These sources informed the design. The vehicle code was implemented for this game. No new runtime dependency or third-party controller was imported.
