# Plan

## Dream
*Big picture*
First-person zombie wave-survival shooter, single player, set in a city that grows bigger with every boss defeated.

## Vision
*Details, features, and user experience*
  Controls: Arrow keys move, Space jump, Mouse look, Click shoot (hold for continuous weapons like
  the flamethrower), R reload, 1-7 switch guns, G grenade, F melee (infinite-ammo backup).

  Guns (unlock via points earned from kills): Pistol (start) -> SMG -> Shotgun -> Assault Rifle -> Sniper Rifle -> Rocket Launcher -> Flamethrower.
  Reload times are modeled after real life, not uniform: pistol/SMG/rifle = quick magazine swap,
  shotgun = noticeably slower (shells loaded one at a time), sniper = slower precision reload,
  rocket launcher = slowest by far (manually breach-loading a single rocket). Flamethrower should
  follow the same principle when built - a fuel tank swap is slow, not a quick magazine reload.

  Zombie types:
  - Regular - melee, average stats, can climb exterior ladders/fire escapes and interior stairs
  - Runner - fast, low health, can climb exterior + interior
  - Brute - slow, tanky, hard-hitting melee, can use interior stairs but NOT exterior ladders
  - Gunner - ranged, can use interior stairs but NOT exterior ladders
  - Boss - every 5 waves, big health pool, hard, multi-phase, ground/street only (never enters buildings)

  City: grid of streets and buildings (lots of them, varied sizes), parked cars as cover/obstacles,
  hills around the outskirts for high ground. Buildings have exterior fire escapes/ladders and
  interior stairs + furniture (tables, chairs, shelves - extra cover, loot spots).

  City progression: Small Town (waves 1-5) -> bigger district each boss cycle -> full Big City by
  progression 5 (~wave 21+) -> stays Big City forever after that, waves continue infinitely.

  Pre-boss hideouts: before each boss (wave 5, 10, 15...), zombie hideouts activate at specific
  buildings, shown via on-screen directional markers. Must clear all hideouts before the boss spawns.
  Boss fight shows a big health bar across the top of the screen.

  Combat: hitscan bullets blocked by buildings/cars/zombies (real cover). Headshots = bonus damage.
  Limited ammo per gun (clip + reserve), scavenge ammo crates around the city to resupply. Grenades
  (limited count, arc throw, AoE) on a separate slot from guns. Explosive cars - shoot to detonate,
  AoE against clusters.

  Juice/atmosphere: day/night cycle, positional audio (growls, footsteps, gunfire), hit markers,
  damage numbers, muzzle flash, screen shake, death animations.

  Visuals: free CC0 assets. Realistic PBR textures (Poly Haven / ambientCG) on environment.
  Stylized/low-poly free models for zombies, guns, cars, buildings. Built placeholder-geometry-first
  so the game loop works before any asset integration.

## Plan
*What are the steps?*
  Phase 1 - Core loop
   1. Project scaffold (Express server + Three.js client, ES modules)
   2. City generation - streets/building grid, parked cars, perimeter hills
   3. FPS movement (arrow keys + mouse look), jump/gravity, collision vs buildings/cars
   4. Pistol hitscan shooting, cover-blocking raycasts, headshots
   5. Zombie AI - Regular, Runner, Brute, Gunner (ground-based only, no climbing yet)
   6. Wave manager (escalating count/mix), HUD (health/wave/points/ammo), game over/restart
   7. Melee backup, hit markers, damage numbers, muzzle flash, screen shake

  Phase 2 - Ammo & guns [DONE]
   8. Ammo crates scattered around city, reload system
   9. Gun unlock economy (points -> unlock) via Wave Complete shop overlay, all 7 guns
      implemented (incl. Flamethrower - continuous fire, burn damage-over-time, slow reload)

  Phase 3 - Grenades & explosives [DONE]
   10. Grenade throw (arc physics, AoE) - G key, starts with 3, bounces off ground/solids,
       2.2s fuse, reuses the explodeAt() AoE system shared with rockets/explosive cars
   11. Explosive/shootable cars [DONE - landed early during Phase 1]

  Phase 4 - Hideouts & bosses [DONE]
   12. Hideout objective system + waypoint markers - every 5 waves, 3 hideouts activate at
       random buildings (red beacon + light), each guarded by 5 zombies; on-screen arrows
       point to uncleared ones; clearing all guards auto-triggers the boss
   13. Boss enemy + boss health bar UI - "The Abomination", 3.2x scale, big health pool that
       scales with wave number, enrages (faster + harder-hitting) below 50% HP, big top-screen
       health bar while active
   14. City progression system (size tiers, regenerate on boss defeat) - developed city
       footprint grows 3->5->6->7->9 blocks across 5 tiers then stays at "Big City" (9 blocks)
       forever, regenerating a fresh layout each subsequent boss cycle. Required refactoring
       city generation from one-shot startup code into a re-callable generateCity() - hills/
       ground/world-boundary are sized for the max tier up front so only buildings/roads/cars/
       windows/ammo crates need to be disposed and rebuilt on each regeneration.

  Phase 5 - Building verticality [DONE]
   15. Exterior ladders/fire escapes (climbable) - ~20% of buildings 6+ units tall get a
       fire escape (rails + rungs) to the roof; walk up and hold Arrow Up to climb, Arrow
       Down to descend, auto-stops at top/bottom
   16. Interior stairs + room furniture - ~35% of single-tier buildings (9x9+ footprint, 2+
       floors tall) become enterable: a doorway (collision gap + dark decal) leads to a
       corner stairwell that ramps smoothly floor-to-floor (up to 4 floors, top floor snapped
       to the real roof height), with floor slabs and scattered furniture props per floor
   17. Zombie climbing behavior (per-type rules) - regular/runner can use both ladders and
       interior stairs, brute/gunner interior stairs only, boss never climbs. Implemented as
       a heuristic (steer toward the entry point, then ascend), not real pathfinding - has a
       stuck-detection sidestep plus a give-up-and-retry fallback for when a neighboring
       obstacle blocks the direct path, since a handful of geometry configurations can't be
       solved by simple steering alone
   18. Indoor ammo crates - about half of enterable buildings get one on a random floor
       (including possibly the roof), reusing the Phase 2 crate system; pickup now checks
       vertical proximity too, not just XZ (needed once crates could be above/below the
       player at the same map position)

   Known limitations/simplifications from this phase: collision only carves a straight
   corridor slot at the door (not a full open room), and zombie climbing is heuristic
   steering rather than true pathfinding - both work well in practice but aren't
   architecturally "correct" the way true navmesh/room collision would be.

   Bug found post-launch (user reported "why can't I enter buildings"): the original
   9x9-minimum-footprint + 35% roll was tuned assuming most buildings would be large -
   split city blocks actually produce mostly small (4.5-6.4 unit) sub-buildings, so the
   real-world eligible pool was much smaller than intended and entire cities could
   generate with zero enterable buildings (confirmed empirically: 0/3 fresh cities had
   any). Fixed with three changes: lowered the size floor to 6 units and raised the roll
   to 55%, made the door/stairwell size scale to the building's actual footprint instead
   of assuming a fixed minimum, and added a deterministic fallback that forces the
   largest eligible building enterable if the random rolls produce zero - verified via
   60 consecutive fresh city generations with zero failures (the first fallback attempt
   still occasionally produced zero due to a floating-point edge case in the size check,
   caught by dumping full building dimensions on failure rather than trusting rounded
   debug output). Also added a small lit fixture + point light above every doorway so
   entrances are actually easy to spot against the wall texture, especially at night.

   Ladders reworked (user reported them being hard to see and not looking like real
   ladders): the original version was rungs only, no side rails at all. Rebuilt with two
   continuous vertical rails (the main thing that makes it read as a ladder from a
   distance), wall-mounting brackets, a landing platform at each floor level like a real
   fire escape, and safety-yellow rungs (a real OSHA convention for permanent ladders,
   and it doubles as a strong "this is climbable" game-readability cue). Verified the
   underlying climb data (b.ladder x/z/axis/bottomY/topY) is untouched by the visual
   rework, so the climbing mechanic itself didn't need any changes.

   Bug found and fixed (user reported getting stuck after jumping off a building while
   zombies swarmed them): collidesWithSolids() has no concept of "already inside" a
   solid - it only prevents moving *into* one. If a player fell from a rooftop and
   landed back within that same building's horizontal footprint (easy to do near a roof
   edge) below the roof-height bypass threshold, every subsequent movement attempt in
   any direction would still land inside that same large footprint and get reverted,
   permanently trapping them with no way out. Confirmed the exact mechanism by
   simulating the scenario directly: placing a test position at a building's center at
   ground level registered as "stuck" via collidesWithSolids, and 30 repeated movement
   calls produced zero net movement. Fixed by detecting this already-penetrating state
   up front and disabling collision blocking for that frame only (letting the entity
   move freely until it exits the solid) - re-ran the same simulation post-fix and
   confirmed the full requested distance (9 units) was covered, fully escaping the
   building. Applies to both the player and zombies, and to cars as well as buildings,
   since it's a general fix in the shared resolveMovement() function.

   Bug found and fixed (user reported the SMG viewmodel looking too small): every gun was
   scaled so its longest bounding-box dimension became the same fixed 0.55 units,
   regardless of shape. Checked the actual model dimensions and found all 6 guns share a
   consistent width/height (~0.16-0.18 x ~0.31-0.46 - the pack is modeled at one scale),
   but their lengths don't track real-world gun proportions at all (the shotgun model is
   shorter than the pistol). The SMG's model has an unusually long thin barrel/foregrip
   dominating its bounding box, so normalizing to that length shrank the entire gun -
   body included - far smaller than a compact model like the pistol. Replaced the single
   shared target with hand-picked per-gun target lengths reflecting how each should
   actually read in an FPS viewmodel (pistol smallest, sniper longest); verified the
   computed scale for every gun lands exactly on its intended target length.

  Phase 6 - Atmosphere polish [DONE]
   19. Day/night cycle - continuous 220s cycle, smoothly interpolates sun position/intensity,
       ambient/hemisphere light, sky/fog color, and fog distance between day and night; windows
       glow warmly once it's dark. Verified numerically at midnight/dawn/midday/dusk.
   20. Positional audio (zombies, gunfire, ambience) - all sounds are synthesized on the fly
       (noise/oscillators + envelopes, no external audio files) via THREE.AudioListener/
       PositionalAudio: gunfire (throttled so continuous weapons like the flamethrower don't
       spam), zombie growls (random per-zombie interval, only within 40 units), melee-hit
       thumps, and positional explosions (grenades/rockets/cars), plus a low ambient drone
       loop that starts on the same click that requests pointer lock (satisfies the
       browser's user-gesture requirement to unsuspend the AudioContext).

  Phase 7 - Real assets [DONE for cars + guns, zombies/buildings intentionally kept
  procedural - see scope note below]
   21. Swap placeholder geometry for free CC0 models/textures
       - PBR ground/wall textures [DONE]: aerial_grass_rock (grass), asphalt_02 (roads),
         concrete_floor_worn_001 (sidewalks), concrete_wall_004 + brick_wall_006 (building
         facades) - all loaded via loadPBR() and applied in-scene.
       - Cars [DONE]: 9 real CC0 models from Kenney's Car Kit (sedan, sedan-sports, suv,
         suv-luxury, hatchback-sports, delivery, police, taxi, van) in public/models/cars/,
         loaded via GLTFLoader, randomly picked per parked car, scaled 1.7x to match this
         world's proportions. Collision bounds computed from each instance's actual
         (post-rotation) bounding box rather than hardcoded, so it's correct regardless of
         which way a car is parked.
       - Guns [DONE, 6 of 7]: real CC0 models from Kenney's Blaster Kit for pistol, SMG,
         shotgun, rifle, sniper, and rocket launcher, dark-tinted to match our gunmetal look
         instead of the pack's bright toy colors (verified via rendered preview before
         committing - the tint fixed what would otherwise have clashed badly with the game's
         tone). The pack ships a separate named "magazine" mesh inside most models, which
         lines up with the existing drop/insert reload animation - extended that animation
         from 3 guns to 4 (added sniper) since its model has one too. Flamethrower keeps its
         original detailed procedural build - no flamethrower shape exists in the source
         pack, and forcing a mismatched substitute would look worse than what's already there.
       - Zombies and building geometry: intentionally left as detailed procedural
         geometry/animation (not swapped) - this was flagged up front as the highest-risk,
         highest-effort part of Phase 7 (would require rewriting the walk-cycle animation
         system around real skeletal AnimationMixer clips) and the user chose "cars + guns"
         scope specifically to avoid that risk this late in the project.

   Real bugs found and fixed while integrating (this phase touches shared infrastructure,
   so regressions here would have been easy to miss):
   - A TDZ crash: the async model-loading block was placed too late in the file - viewmodels
     are built earlier at module load, so referenced the model templates before they existed.
     Moved the loading block to near the top of the file, before anything that depends on it.
   - The same shared-resource-disposal bug pattern hit twice more (same class of bug fixed
     for car wheel materials back in the visual-polish pass): damageCar()'s explosion cleanup
     manually disposed every material/geometry on a car mesh, which would have destroyed the
     shared template resources reused by every other car of that same model. Fixed by routing
     through disposeObject3D() (which already respects protectedResources) and registering
     each car template's resources as protected, same treatment as the gun/wheel materials.
   - Forgot to copy the Car Kit's own colormap.png texture (only copied the gun pack's) -
     cars loaded but silently rendered without their real colors/livery until caught via
     console error inspection and fixed.

## Action
*How far along are we in the steps?*
  Phase 1 through 7 complete (Phase 7 scoped to cars + guns per explicit choice - zombies/
  buildings stay procedural). This is the last phase in the original plan.

  Phase 7 (latest): real CC0 models for cars (Kenney Car Kit, 9 variants) and 6 of 7 guns
  (Kenney Blaster Kit, dark-tinted to fit the game's tone), verified end-to-end - magazine
  reload animation confirmed working against the real model's actual rest position (not the
  origin-based assumption the old procedural geometry allowed), car collision bounds
  confirmed correct including for rotated/parked cars, all 6 real guns confirmed building
  without error with correct magazine detection. Found and fixed 3 real bugs along the way
  (see Phase 7 plan notes above for detail): a TDZ crash from load-order, the shared-resource-
  disposal bug pattern recurring in damageCar(), and a missing car texture file.

  Phase 6: day/night cycle + positional audio, both verified working (day/night
  numerically checked at all 4 times of day; audio functions confirmed to fire without
  errors and the AudioContext correctly resumes on the same click that starts pointer lock).

  Phase 5: building verticality - ladders, interior stairs/floors/furniture,
  per-type zombie climbing, indoor ammo crates. Found and fixed two real bugs during
  testing: (1) zombie ladder-climb steering targeted the exact ladder point, which sits ON
  the solid collision wall and is physically unreachable by an entity with nonzero radius -
  fixed by offsetting the steering target outward; (2) the ammo crate bob animation and
  pickup check both ignored crate height (fine when crates were only ever on the ground,
  became a real bug once indoor crates could sit above/below the player at the same XZ).

  Phase 4: hideout assault + boss fight + city progression, verified end-to-end (hideouts
  spawn -> guards cleared -> boss auto-spawns -> enrage triggers below 50% HP -> boss death
  regenerates a bigger city and returns to normal waves).

  Phase 3: grenades (G key) with real arc physics, bounce off ground/buildings/cars, detonate
  via the shared explodeAt() AoE system after a 2.2s fuse.

  Also added along the way: first-person weapon viewmodels for all 7 guns (detailed per-gun
  geometry - sights, scopes, bipods, etc.), a magazine drop/insert reload animation for the
  3 magazine-fed guns, a bottom-screen weapon toolbar, PBR textures, windowed/tiered
  skyscraper buildings, detailed cars, organic hills, shambling-animated zombies with grime
  texture. Fixed real bugs found along the way: melee aiming at zombie feet instead of body
  center, world boundary/void bug, camera never added to scene (blocked viewmodel rendering).

  Next up: wire the downloaded car .glb models into game.js (GLTFLoader + swap placeholder
  car geometry), then source models for zombies/guns/buildings - remaining work in Phase 7,
  the last phase in the plan.
