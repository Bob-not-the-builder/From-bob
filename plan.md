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
  - Boss - every 15 waves, big health pool, hard, multi-phase, ground/street only (never enters buildings)

  City: grid of streets and buildings (lots of them, varied sizes), parked cars as cover/obstacles,
  hills around the outskirts for high ground. Buildings have exterior fire escapes/ladders and
  interior stairs + furniture (tables, chairs, shelves - extra cover, loot spots).

  City progression: Small Town (waves 1-15) -> bigger district each boss cycle -> full Big City by
  progression 5 (~wave 61+) -> stays Big City forever after that, waves continue infinitely.

  Pre-boss hideouts: before each boss (wave 15, 30, 45...), zombie hideouts activate at specific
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

  Phase 2 - Ammo & guns
   8. Ammo crates scattered around city, reload system
   9. Gun unlock economy (points -> unlock) via Wave Complete shop overlay, all 7 guns
      implemented (incl. Flamethrower - continuous fire, burn damage-over-time, slow reload)

  Phase 3 - Grenades & explosives
   10. Grenade throw (arc physics, AoE) - G key, starts with 3, bounces off ground/solids,
       2.2s fuse, reuses the explodeAt() AoE system shared with rockets/explosive cars
   11. Explosive/shootable cars

  Phase 4 - Hideouts & bosses
   12. Hideout objective system + waypoint markers - every 15 waves, 3 hideouts activate at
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

  Phase 5 - Building verticality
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

  Phase 6 - Atmosphere polish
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

  Phase 7 - Real assets
   21. Swap placeholder geometry for free CC0 models/textures
       - PBR ground/wall textures: aerial_grass_rock (grass), asphalt_02 (roads),
         concrete_floor_worn_001 (sidewalks), concrete_wall_004 + brick_wall_006 (building
         facades) - all loaded via loadPBR() and applied in-scene.
       - Car models: 8 CC0 .glb models (sedan, sedan-sports, suv, suv-luxury, hatchback-sports,
         delivery, police, taxi) sourced into public/models/cars/, wired in via GLTFLoader.
       - Zombies, guns, buildings: source and swap in free CC0 models.


## Action
*How far along are we in the steps?*

