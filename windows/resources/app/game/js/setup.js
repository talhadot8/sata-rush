// Everything you tune about a car, shared by all of them. cars.js lists the cars and what one of them changes. SI units unless a comment says otherwise. Angles are radians.
export const VEHICLE=Object.freeze({
  hz:120,                         // race ticks per second, the same on every machine in a LAN race
  substeps:4,                     // tyre and wheel steps in one tick

  // ---- Weight
  mass:1500,                      // kg
  inertia:2350,                   // kg m2, resistance to turning. Higher feels heavier on turn-in
  pitchInertia:1900,              // kg m2
  rollInertia:560,                // kg m2
  cgHeight:.32,                   // m. Higher moves more weight under braking, power and cornering
  frontArm:1.485,                 // m, centre of gravity to the front axle
  rearArm:1.315,                  // m, centre of gravity to the rear axle
  trackWidth:1.952,               // m
  wheelRadius:.384,               // m
  wheelInertia:1.7,               // kg m2, one wheel with its tyre and brake disc
  gravity:9.81,

  // ---- Body and what it hits
  // The car from above: [m ahead of the centre of gravity, half width], from nose to tail. cars.js has those of the other cars.
  outline:Object.freeze([[2.42,.85],[2,1.12],[-1.7,1.13],[-1.94,1.07]]),
  contact:Object.freeze({
    fenceBounce:.12,              // share of the speed into a fence that comes back
    fenceFriction:.1,             // higher: a scrape costs more speed, and the nose digs in from a smaller angle
    carBounce:.2, carFriction:.2, // against another car
    inertia:1.8,                  // times the inertia above, in a hit only. Higher: a hit turns the car less
    noseTurn:1.6, noseGrip:25     // rad/s and rad/s2. Steering with the throttle on drags a nose that stands against a fence along it
  }),

  // ---- Tyres
  tyre:Object.freeze({
    frontGrip:1.75,               // friction at the best slip, normal load
    rearGrip:1.9,                 // lower it for an easier slide
    speedGrip:.01, speedGripTo:70, // share added per m/s of speed, up to this speed. Racing games do this to feel planted
    driveGrip:1.1,                // extra grip for driving and braking over cornering
    slideGrip:.98,                // share of the grip left in a full slide
    hotLoss:.3,                   // grip lost in a fast slide: what makes sliding through a sweeper slow
    hotScrub:18,                  // m/s of sliding where half of that is gone
    loadLoss:.1,                  // grip lost when the load on one tyre doubles
    frontPeak:.135,               // sideways slip with the most grip, tan of 7.7 degrees
    rearPeak:.13,
    drivePeak:.115,               // spin or lock-up slip with the most grip
    relaxation:.32,               // m the tyre rolls before its force has built up
    rolling:.012,                 // rolling resistance, share of the load
    shoulder:.6,                  // grip off the road
    shoulderRolling:.09           // rolling resistance off the road
  }),

  // ---- Suspension, per wheel
  suspension:Object.freeze({
    frontSpring:30000,            // N/m
    rearSpring:34000,
    bump:3300,                    // N s/m, wheel moving up
    rebound:4900,                 // N s/m, wheel moving down
    frontBar:8500,                // N/m anti-roll bar, acts on the left-right difference
    rearBar:14000,                // stiffer rear bar: looser tail
    travel:.07,                   // m before the bump stop
    bumpStop:160000,              // N/m
    rollCentre:.05,               // m, share of the sideways load that skips the springs
    antiDive:.25,                 // share of the braking and drive load that skips the springs
    envelope:110                  // 1/s, how fast the tyre follows small bumps
  }),

  // ---- Engine and gearbox
  engine:Object.freeze({
    // rpm, Nm. 560 kW at 7800
    torque:Object.freeze([[0,300],[1500,430],[2500,590],[3500,690],[5000,750],[6200,760],[7000,733],[7800,686],[8600,590],[9000,500]]),
    idle:950, limiter:8550, inertia:.13,
    freeRevs:4800,                // rpm above idle at full throttle with the handbrake on
    efficiency:.83,               // share of the torque that reaches the tyres
    friction:70, frictionPerRpm:.03, // Nm, engine braking
    clutchBite:1150,              // rpm
    launchGrip:.15,               // Nm per rpm above the bite in first. Lower revs the engine more on a launch
    clutchGrip:1.6,               // the same in the other gears
    clutchMax:1500                // Nm
  }),
  gearbox:Object.freeze({
    // Road speed at the limiter in each gear, km/h
    speeds:Object.freeze([82,122,165,211,258,306,350]),
    reverse:45,
    shiftTime:.09,                // s without drive
    upshift:8250, spinning:6100,  // rpm at road speed. The second counts on the limiter in a slide
    kickdown:5900, braking:6600, cruising:3000, sliding:5000, // rpm the lower gear may reach
    reverseSpeed:7                // m/s
  }),
  differential:Object.freeze({preload:90,lock:.45}), // Nm, share of the drive torque
  // Light traction control. More slip lets the throttle push the tail out.
  traction:Object.freeze({
    slip:.03, slipFast:.02,       // wheelspin it allows below slow and above fast
    slow:20, fast:33,             // m/s
    slideFrom:.11,                // rad. Below it the throttle keeps its grip, above it holds the slide
    slide:.7,                     // extra wheelspin per radian of slide, so the throttle can hold it
    slideSlow:32, slideNone:50,   // m/s. Full below the first, gone above the second
    launch:1.1, reverse:.3,        // m/s of wheelspin it always allows
    overrun:.1                    // slip the engine may cause when you lift. Higher: looser tail on a lift
  }),

  // ---- Brakes
  brakes:Object.freeze({
    front:1500, rear:700,         // Nm per wheel, full pedal. More takes grip away from the steering
    body:12,                      // m/s2 straight on the body, so it costs no grip. The main setting for brake strength
    dive:.02,                     // rad the nose dips under it. Only for the eye: real load there would unstick the rear tyres
    hand:5200,                    // Nm per rear wheel
    slip:.1, rearSlip:.08,        // ABS target slip. A lower one at the rear keeps the car straight
    speed:11, handSpeed:14        // pedal travel per second
  }),
  reverseDelay:.45,               // s stopped before S selects reverse

  // ---- Air
  drag:.63,                       // N per (m/s)2
  downforce:1.05,                 // N per (m/s)2
  aeroBalance:.44,                // share on the front axle

  // ---- What the rivals' simpler cars may do: m/s, then m/s2
  rivals:Object.freeze({topSpeed:88,traction:11.5,braking:17}),

  // ---- Driver
  throttleRise:5, throttleFall:11, // pedal travel per second
  radius:3.4, minRadius:3.1, maxRadius:6, // m, parking turn
  steering:Object.freeze({
    // How quickly the hands move, 1/s. Higher is quicker: 90% of the way takes about 3.9 divided by this.
    turnIn:16, turnInFast:9,      // at 40 and 220 km/h
    weight:.4,                    // share of that lost at the limit of the grip. Higher: a heavier wheel
    release:13, releaseLoaded:16, // the wheel straightening by itself, on a straight and at the limit
    opposite:22,                  // steering to the other side, to catch a slide
    soft:.3, softFast:1,          // 0 to 1, how gentle the steering is around the centre at 40 and 220 km/h
    rate:6.5,                     // rad/s at the road wheels
    corner:17,                    // m/s2 the steering angle is sized for at a standstill, more with speedGrip
    reserve:.08, reserveFast:.1,  // extra angle at low and high speed
    centring:.9,                  // how much the wheels straighten in a corner with grip, 1 to 2 degrees
    centreFrom:.07, centreTo:.14, // rad of slide where that fades to nothing: in a slide only the driver steers
    catch:.1,                     // share of the normal steering left beyond the direction of travel at full countersteer
    lock:.72
  }),
  // In a slide the rear tyres give up part of their grip and the front ones keep it, so the car still turns.
  slide:Object.freeze({
    from:.1, full:.22,           // rad of slide where that starts and where it is complete
    build:8, recover:1.2, recoverLifted:6, // per second. Slow on the throttle, so one slide can swing into the next
    rearLoss:.3,                  // share of the rear grip it costs. Higher: easier to hold, slower through the corner
    rearBite:.35,                 // extra rear grip with the throttle lifted: how firmly the car pulls itself out of a slide
    keep:.8                       // share of the speed the sliding tyres would cost that the throttle gives back
  }),
  assist:Object.freeze({
    damping:1.6, dampingFast:3.6, // 1/s below 80 and above 220 km/h, calms the nose when it turns faster than the car travels
    slideDamping:7,               // 1/s more in a full slide. Higher: the angle changes slower, so there is time to countersteer
    // Stability control: the foot brake ends a slide. The handbrake switches it off.
    brakeAngle:.08, brakeHelp:24, // rad, 1/s2 per rad beyond it. More help straightens the car sooner
    brakeDamping:5,               // 1/s on top of damping, stops it swinging to the other side
    brakeRelease:.3               // rad of slide where the rear brakes have let go, so the rear tyres hold the road
  })
});
