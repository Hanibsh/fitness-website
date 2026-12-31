// Presentation taxonomy + educational copy for the exercise-bank hubs.
//
// This is a BROWSE/DISPLAY layer only. It groups exercises by reading each
// row's `muscles` map (see exerciseBank.js) and NEVER touches the stored
// `category` field or the engine's volume math. The engine's own rollup
// (engineConfig.js `ATOM_TO_GROUP`) stays the single source of truth for
// effective-volume and recovery numbers — this file just decides how the bank
// is navigated and what each muscle group is explained as.
//
// Note the deliberate divergence from muscle-taxonomy.mjs `HOME_CATEGORIES`:
// "Glutes" is surfaced as its own top-level browse tile here (it's huge and
// people look for it directly), even though the engine still rolls Glute Max up
// under Legs for volume purposes. Slugs below also power the dashboard's
// "what is this muscle?" deep-links, so keep them stable.
//
// COPY NOTE: anatomy and function lines were checked against anatomy references
// (StatPearls, Kenhub, Elsevier) on 2026-12-31. Check any new claim too.

// Home categories in landing order. A category either:
//   - `subs`   → splits into subcategory hubs (genuinely different muscles or
//                regions), or
//   - `source` → lists exercises from that stored `category` directly, or
//   - `atoms`  → is a derived tile pulled by primary mover across all categories
//                (used for Glutes, promoted out of Legs).
// Split categories still list their full `source` roster below the sub tiles.
export const CATEGORIES = [
  { slug: 'chest', name: 'Chest', source: 'Chest', subs: ['upper-chest', 'middle-chest', 'lower-chest'] },
  { slug: 'back', name: 'Back', source: 'Back', subs: ['lats', 'mid-back', 'spinal-erectors'] },
  { slug: 'shoulders', name: 'Shoulders', source: 'Shoulders', subs: ['front-delts', 'side-delts', 'rear-delts'] },
  { slug: 'arms', name: 'Arms', source: 'Arms', subs: ['biceps', 'triceps', 'forearms'] },
  { slug: 'legs', name: 'Legs', source: 'Legs', subs: ['glutes', 'quads', 'hamstrings', 'calves', 'adductors', 'abductors', 'tibialis'] },
  { slug: 'traps', name: 'Neck and Traps', source: 'Neck and Traps', subs: ['upper-traps', 'mid-traps', 'lower-traps'] },
  { slug: 'core', name: 'Core', source: 'Core', subs: ['abs', 'obliques'] },
]

// Subcategory slug → { name, parent, value|atoms }. Two membership modes:
//   - `value` → matches the row's stored `subCategory` column exactly (Arms and
//     Legs are split in the data itself — the source of truth).
//   - `atoms` → derived: an exercise falls in the subcategory when one of these
//     atoms is among its PRIMARY (highest-weight) movers. Used where the data
//     carries no explicit subCategory (delt heads, chest regions, back muscles).
export const SUBCATEGORIES = {
  'upper-chest': { name: 'Upper Chest', short: 'Upper', parent: 'chest', atoms: ['Upper Chest'] },
  'middle-chest': { name: 'Middle Chest', short: 'Middle', parent: 'chest', atoms: ['Middle Chest'] },
  'lower-chest': { name: 'Lower Chest', short: 'Lower', parent: 'chest', atoms: ['Lower Chest'] },
  lats: { name: 'Lats', parent: 'back', atoms: ['Lats'] },
  'mid-back': { name: 'Mid Back', parent: 'back', atoms: ['Mid Back', 'Rhomboids', 'Teres Major'] },
  'spinal-erectors': { name: 'Spinal Erectors', parent: 'back', atoms: ['Spinal Erectors'] },
  'front-delts': { name: 'Front Delts', short: 'Front', parent: 'shoulders', atoms: ['Front Delts'] },
  'side-delts': { name: 'Side Delts', short: 'Side', parent: 'shoulders', atoms: ['Side Delts'] },
  'rear-delts': { name: 'Rear Delts', short: 'Rear', parent: 'shoulders', atoms: ['Rear Delts', 'Rotator Cuff'] },
  biceps: { name: 'Biceps', parent: 'arms', value: 'Biceps' },
  triceps: { name: 'Triceps', parent: 'arms', value: 'Triceps' },
  forearms: { name: 'Forearms', parent: 'arms', value: 'Forearms' },
  glutes: { name: 'Glutes', parent: 'legs', value: 'Glutes' },
  quads: { name: 'Quads', parent: 'legs', value: 'Quads' },
  hamstrings: { name: 'Hamstrings', parent: 'legs', value: 'Hamstrings' },
  calves: { name: 'Calves', parent: 'legs', value: 'Calves' },
  adductors: { name: 'Adductors', parent: 'legs', value: 'Adductors' },
  abductors: { name: 'Abductors', parent: 'legs', value: 'Abductors' },
  tibialis: { name: 'Tibialis', parent: 'legs', value: 'Tibialis' },
  'upper-traps': { name: 'Upper Traps', short: 'Upper', parent: 'traps', atoms: ['Upper Traps'] },
  'mid-traps': { name: 'Mid Traps', short: 'Mid', parent: 'traps', atoms: ['Mid Traps'] },
  'lower-traps': { name: 'Lower Traps', short: 'Lower', parent: 'traps', atoms: ['Lower Traps'] },
  // Hip flexors count as abs, as in the engine: leg raises train both.
  abs: { name: 'Abs', parent: 'core', atoms: ['Rectus Abdominis', 'Transverse Abdominis', 'Hip Flexors'] },
  obliques: { name: 'Obliques', parent: 'core', atoms: ['Obliques'] },
}

// Educational copy, keyed by category OR subcategory slug.
//   anatomy   → where the muscle is
//   functions → what it does
//   training  → which exercises to pick and how to do them well. Never reps,
//               sets, frequency, volume or recovery: those belong to the split.
// One to three short lines each, no closing line, each point said once.
export const MUSCLE_INFO = {
  // ---- Categories ----
  chest: {
    anatomy: [
      'One muscle with three regions: upper from the collarbone, middle from the breastbone, lower from the ribs.',
      'All three meet in one tendon on the upper arm.',
    ],
    functions: [
      'Pulls the upper arm across the body and turns it inward.',
      'The upper fibers raise the arm, the lower fibers pull it down.',
    ],
    training: [
      'Use incline, flat and decline or dip angles to cover all three regions.',
      'Combine presses with flyes.',
      'Get a full stretch at the bottom.',
    ],
  },
  back: {
    anatomy: [
      'Lats: a wide fan from the lower spine and pelvis to the upper arm.',
      'Mid back: the rhomboids, mid traps and teres major, around the shoulder blades.',
      'Erectors: long columns along the spine.',
    ],
    functions: [
      'Lats pull the arm down and back.',
      'The mid back pulls the shoulder blades together.',
      'Erectors straighten the spine and keep it from rounding.',
    ],
    training: [
      'Pulldowns and pull-ups for the lats, rows for the mid back.',
      'Back extensions and deadlifts for the erectors.',
      'Let the shoulder blades move through every rep.',
    ],
  },
  shoulders: {
    anatomy: [
      'Three heads around the shoulder: front, side and rear.',
      'The four rotator cuff muscles sit underneath and keep the joint centered.',
    ],
    functions: [
      'Front raises the arm forward.',
      'Side lifts it out to the side.',
      'Rear pulls it back and turns it outward.',
    ],
    training: [
      'Front: overhead and incline presses.',
      'Side: lateral raises.',
      'Rear: reverse flyes and face pulls.',
    ],
  },
  arms: {
    anatomy: [
      'Front: the biceps, with the brachialis underneath.',
      'Back: the triceps, with three heads.',
      'Below the elbow: the forearms.',
    ],
    functions: [
      'Biceps and brachialis bend the elbow. The biceps also turns the palm up.',
      'Triceps straightens the elbow.',
      'Forearms move the wrist and close the hand.',
    ],
    training: [
      'Curls for the front, extensions and pushdowns for the back.',
      'Keep the upper arm still so the elbow does the work.',
    ],
  },
  forearms: {
    anatomy: [
      'About twenty small muscles.',
      'Palm side: the flexors. Outer side: the extensors.',
      'The brachioradialis runs along the thumb side, up past the elbow.',
    ],
    functions: [
      'Flexors curl the wrist and close the hand.',
      'Extensors bend the wrist back and open the hand.',
      'The brachioradialis helps bend the elbow.',
    ],
    training: [
      'Wrist curls for the flexors, reverse wrist curls for the extensors.',
      'Reverse and hammer curls for the brachioradialis.',
    ],
  },
  traps: {
    anatomy: [
      'The traps run from the base of the skull to the shoulders and down to the mid back.',
      'Three regions: upper, middle and lower.',
      'The neck has its own muscles in front and behind.',
    ],
    functions: [
      'Upper fibers lift the shoulders, middle fibers pull the blades together, lower fibers pull them down.',
      'Upper and lower fibers turn the blades up when you reach overhead.',
      'Neck muscles bend, straighten and turn the head.',
    ],
    training: [
      'Upper: shrugs and upright rows.',
      'Middle: rows and T-raises.',
      'Lower: Y-raises.',
    ],
  },
  core: {
    anatomy: [
      'Front: the rectus abdominis, the six-pack muscle.',
      'Sides: the external and internal obliques, in two layers.',
      'Deepest: the transverse abdominis, wrapped around the waist like a belt.',
    ],
    functions: [
      'The rectus abdominis curls the ribs toward the pelvis.',
      'The obliques turn the trunk and bend it sideways.',
      'Together they brace the spine under load.',
    ],
    training: [
      'Crunches and leg raises for the front.',
      'Twists and cable work for the sides.',
      'Planks for bracing.',
    ],
  },
  legs: {
    anatomy: [
      'Hips: the glutes, with the abductors on the side.',
      'Thigh: quads in front, hamstrings behind, adductors on the inside.',
      'Lower leg: calves behind, tibialis in front.',
    ],
    functions: [
      'Glutes and hamstrings straighten the hip.',
      'Quads straighten the knee, hamstrings bend it.',
      'Calves point the foot down, the tibialis pulls it up.',
    ],
    training: [
      'Start with a squat or leg press, and a hinge like the RDL.',
      'Add extensions, curls and calf raises for what those miss.',
    ],
  },
  glutes: {
    anatomy: [
      'The gluteus maximus runs from the pelvis and tailbone to the outer thigh.',
      'The gluteus medius and minimus sit on the side of the hip.',
    ],
    functions: [
      'Straightens the hip: standing up, climbing, sprinting.',
      'Turns the thigh outward and tucks the pelvis.',
    ],
    training: [
      'Hip thrusts and deep squats both build them.',
      'Kickbacks and glute-focused back extensions add direct work.',
      'Straighten the hip fully at the top without arching the lower back.',
    ],
  },

  // ---- Subcategories: chest regions ----
  'upper-chest': {
    anatomy: [
      'The top region of the chest, from the inner collarbone down to the upper arm.',
    ],
    functions: [
      'Raises the arm and pulls it across the body, together with the front delt.',
    ],
    training: [
      'Incline presses and low-to-high flyes.',
      'Use a low incline. A steep one shifts the work to the front delts.',
    ],
  },
  'middle-chest': {
    anatomy: [
      'The middle region of the chest, running from the breastbone across to the upper arm.',
    ],
    functions: [
      'Pulls the arm straight across the chest.',
    ],
    training: [
      'Flat presses, push-ups and chest-height flyes.',
      'Dumbbells allow a deeper stretch than a barbell.',
    ],
  },
  'lower-chest': {
    anatomy: [
      'The bottom region of the chest, running from the lower ribs up to the upper arm.',
    ],
    functions: [
      'Pulls the arm down and across the body.',
    ],
    training: [
      'Dips, decline presses and high-to-low flyes.',
      'On dips, lean slightly forward.',
    ],
  },

  // ---- Subcategories: back muscles ----
  lats: {
    anatomy: [
      'From the lower half of the spine, the pelvis and the lower ribs to the front of the upper arm.',
    ],
    functions: [
      'Pulls the arm down, back and in toward the body.',
      'Turns the arm inward.',
    ],
    training: [
      'Pulldowns, pull-ups and pullovers. Reach all the way up at the top.',
      'In rows, keep the elbows close to the body.',
    ],
  },
  'mid-back': {
    anatomy: [
      'The rhomboids run from the spine to the inner edge of each shoulder blade, under the traps.',
      'The teres major runs from the bottom of the blade to the upper arm.',
    ],
    functions: [
      'The rhomboids pull the shoulder blades together and hold them steady.',
      'The teres major helps the lats pull the arm down and back.',
    ],
    training: [
      'Rows with the elbows out to the sides.',
      'Let the blades spread, then squeeze them together.',
      'Chest support takes the momentum out.',
    ],
  },
  'spinal-erectors': {
    anatomy: [
      'Three columns on each side of the spine, from the pelvis up to the skull.',
    ],
    functions: [
      'Straighten the spine and bend it sideways.',
      'Hold it steady in squats, deadlifts and rows.',
    ],
    training: [
      'Back extensions and deadlifts.',
      'RDLs and good mornings work them too.',
    ],
  },

  // ---- Subcategories: delt heads ----
  'front-delts': {
    anatomy: [
      'The front head of the shoulder, from the collarbone to the outer upper arm.',
    ],
    functions: [
      'Raises the arm forward and turns it inward.',
    ],
    training: [
      'Overhead presses are the main lift.',
      'Bench and incline presses train them too.',
    ],
  },
  'side-delts': {
    anatomy: [
      'The middle head, from the bony tip of the shoulder to the outer upper arm.',
    ],
    functions: [
      'Lifts the arm out to the side.',
    ],
    training: [
      'Lateral raises: cable, machine or dumbbell.',
      'Cables keep tension at the bottom, where dumbbells have almost none.',
      'Lead with the elbows and don’t swing.',
    ],
  },
  'rear-delts': {
    anatomy: [
      'The back head, from the ridge of the shoulder blade to the outer upper arm.',
      'The rotator cuff sits underneath.',
    ],
    functions: [
      'Pulls the arm back and turns it outward.',
    ],
    training: [
      'Reverse flyes, face pulls and wide-grip rows.',
      'Go light enough that you don’t swing.',
    ],
  },

  // ---- Subcategories: arms ----
  biceps: {
    anatomy: [
      'Two heads: long on the outside, short on the inside. Both cross the shoulder and the elbow.',
      'The brachialis lies underneath.',
    ],
    functions: [
      'Bends the elbow and turns the palm up.',
      'Helps a little to raise the arm at the shoulder.',
    ],
    training: [
      'Incline curls stretch the long head.',
      'Hammer and reverse curls shift work to the brachialis.',
      'Lower slowly, all the way down.',
    ],
  },
  triceps: {
    anatomy: [
      'Three heads: long, lateral and medial.',
      'Only the long head crosses the shoulder.',
    ],
    functions: [
      'Straightens the elbow.',
      'The long head also helps pull the arm down and back.',
    ],
    training: [
      'Overhead extensions stretch the long head.',
      'Pushdowns, skull crushers and dips cover the rest.',
      'Straighten the elbow fully at the end.',
    ],
  },

  // ---- Subcategories: legs ----
  quads: {
    anatomy: [
      'Four muscles on the front of the thigh: three vastus muscles and the rectus femoris.',
      'Only the rectus femoris crosses the hip as well as the knee.',
    ],
    functions: [
      'All four straighten the knee.',
      'The rectus femoris also lifts the thigh.',
    ],
    training: [
      'Squats, leg presses and split squats, as deep as you can control.',
      'Add leg extensions for the rectus femoris, which squats train less.',
    ],
  },
  hamstrings: {
    anatomy: [
      'Three muscles on the back of the thigh: biceps femoris, semitendinosus and semimembranosus.',
      'They cross the hip and the knee, except the short head of the biceps femoris.',
    ],
    functions: [
      'Bend the knee and straighten the hip.',
      'Slow the leg down when you run.',
    ],
    training: [
      'Do both a curl and a hinge like the RDL.',
      'Seated curls stretch them more than lying curls.',
      'In hinges, lower slowly into the stretch.',
    ],
  },
  calves: {
    anatomy: [
      'The gastrocnemius is the visible part, with two heads. It crosses the knee and the ankle.',
      'The soleus lies underneath and crosses only the ankle.',
    ],
    functions: [
      'Point the foot down and push you off the ground.',
      'The soleus also keeps you upright when you stand.',
    ],
    training: [
      'Straight-leg raises train both.',
      'Seated raises train mostly the soleus.',
      'Pause in the stretch instead of bouncing.',
    ],
  },
  adductors: {
    anatomy: [
      'Five muscles on the inner thigh. The adductor magnus is the largest.',
    ],
    functions: [
      'Pull the leg in toward the midline.',
      'The adductor magnus also helps straighten the hip out of a deep squat.',
    ],
    training: [
      'The adduction machine and cable adductions.',
      'Copenhagen adductions need no machine.',
      'Deep squats work them too.',
    ],
  },
  abductors: {
    anatomy: [
      'The gluteus medius and minimus on the side of the hip, partly under the gluteus maximus.',
    ],
    functions: [
      'Lift the leg out to the side.',
      'Keep the pelvis level when you stand on one leg.',
    ],
    training: [
      'The abduction machine, with a pause when the legs are wide.',
      'Lunges and split squats work them too.',
    ],
  },
  tibialis: {
    anatomy: [
      'Front of the shin, from below the knee to the inside of the foot.',
    ],
    functions: [
      'Pulls the foot up, the opposite of the calves.',
      'Lowers the foot softly after the heel lands.',
    ],
    training: [
      'Toe raises: tib bar, cable, dumbbell or against a wall.',
      'Lower slowly.',
    ],
  },
  'upper-traps': {
    anatomy: [
      'From the base of the skull and the neck to the collarbone and the tip of the shoulder.',
    ],
    functions: [
      'Lifts the shoulders.',
      'Helps turn the shoulder blades up when the arms go overhead.',
    ],
    training: [
      'Shrugs: pause at the top, then lower into the stretch.',
      'Upright rows: use a wide grip and stop at shoulder height.',
    ],
  },
  'mid-traps': {
    anatomy: [
      'From the upper spine straight across to the shoulder blades, on top of the rhomboids.',
    ],
    functions: [
      'Pulls the shoulder blades together.',
    ],
    training: [
      'Rows, Kelso shrugs and T-raises.',
      'Let the blades spread, then squeeze.',
      'Go light on T-raises, or the rear delts take over.',
    ],
  },
  'lower-traps': {
    anatomy: [
      'From the middle and lower part of the upper back, up to the shoulder blades.',
    ],
    functions: [
      'Pulls the shoulder blades down.',
      'Helps turn them up when the arms go overhead.',
    ],
    training: [
      'Incline Y-raises, thumbs up.',
      'Keep the shoulders away from the ears, or the upper traps take over.',
    ],
  },
  abs: {
    anatomy: [
      'The rectus abdominis runs from the pubic bone to the ribs. Bands of tendon make the six-pack.',
      'The transverse abdominis sits deeper, wrapped around the waist like a belt.',
    ],
    functions: [
      'Curls the ribs and pelvis toward each other.',
      'Keeps the lower back from arching under load.',
    ],
    training: [
      'Crunches: round the spine up, then stretch all the way back.',
      'Leg raises: curl the pelvis up at the top, or the hip flexors do most of the work.',
    ],
  },
  obliques: {
    anatomy: [
      'Two layers on each side of the waist, external over internal, with fibers in opposite diagonals.',
    ],
    functions: [
      'Turn the trunk and bend it to the side.',
      'Keep it from twisting when the load is on one side.',
    ],
    training: [
      'Russian twists and cable twists.',
      'Turn from the ribs, not just the arms.',
      'Go slowly, without momentum.',
    ],
  },
}

// ---- Dashboard deep-links --------------------------------------------------
// The dashboard reports volume/recovery per ENGINE_MUSCLE (engineConfig.js).
// Map each of those labels to its explainer hub so a "?" next to "Quads" can
// answer "what even is that?" — the exact gap a beginner hit.
export const ENGINE_MUSCLE_TO_SLUG = {
  Chest: 'chest',
  Lats: 'lats',
  'Upper Back': 'mid-back',
  'Lower Back': 'spinal-erectors',
  'Neck & Traps': 'traps',
  'Front Delts': 'front-delts',
  'Side Delts': 'side-delts',
  'Rear Delts': 'rear-delts',
  Biceps: 'biceps',
  Triceps: 'triceps',
  Forearms: 'forearms',
  Abs: 'abs',
  Obliques: 'obliques',
  Quads: 'quads',
  Hamstrings: 'hamstrings',
  Glutes: 'glutes',
  Adductors: 'adductors',
  Abductors: 'abductors',
  Calves: 'calves',
  Tibialis: 'tibialis',
}

// Path to a slug's hub, resolving subcategory slugs through their parent.
export function hubPath(slug) {
  const sub = SUBCATEGORIES[slug]
  return sub ? `/exercises/group/${sub.parent}/${slug}` : `/exercises/group/${slug}`
}

// Path to the explainer for a dashboard ENGINE_MUSCLE label, or null.
export function muscleHref(engineMuscle) {
  const slug = ENGINE_MUSCLE_TO_SLUG[engineMuscle]
  return slug ? hubPath(slug) : null
}

export function categoryBySlug(slug) {
  return CATEGORIES.find((c) => c.slug === slug) || null
}
