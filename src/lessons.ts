export interface Group {
  title: string
  items: string[]
  changed?: number
  area?: 'frame' | 'heap'
}
export interface Step { line: number; title: string; explanation: string; groups: Group[] }
export interface Lesson { name: string; subtitle: string; scope: string; source: string; code: string[]; steps: Step[] }

export function javaHash(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index++) {
    hash = (Math.imul(31, hash) + value.charCodeAt(index)) | 0
  }
  return hash
}

export function bucketIndex(key: string, capacity: number) {
  const hash = javaHash(key)
  return (hash ^ (hash >>> 16)) & (capacity - 1)
}

const frame = (items: string[], changed?: number): Group => ({title: 'main frame', items, changed, area: 'frame'})
const bump = (items: string[], changed?: number): Group => ({title: 'bump frame · top', items, changed, area: 'frame'})
const heap = (value: number): Group => ({title: 'Heap', area: 'heap', items: ['Box @1  ·  value = ' + value], changed: 0})
const stack: Lesson = {
  name: 'Stack & heap',
  subtitle: 'Follow a reference across a method call.',
  scope: 'Java SE 21 JVM frames and references. The diagram omits operand stacks and represents object identity as @1. Real JVM references do not expose a fixed address.',
  source: 'https://docs.oracle.com/javase/specs/jvms/se21/html/jvms-2.html',
  code: ['public static void main(String[] args) {', '  Box a = new Box(7);', '  Box b = a;', '  bump(b);', '  System.out.println(a.value);', '}', '', 'static void bump(Box target) {', '  target.value++;', '}'],
  steps: [
    {line: 1, title: 'Enter main', explanation: 'Invoking main creates a frame for this thread. Its local variables will live in that frame.', groups: [frame(['args → String[]']), {title: 'Heap', area: 'heap', items: ['No Box allocated']}]},
    {line: 2, title: 'Allocate a Box', explanation: 'The new Box holds 7. The local variable a receives a reference to it.', groups: [frame(['args → String[]', 'a → Box @1'], 1), heap(7)]},
    {line: 3, title: 'Copy the reference', explanation: 'Assigning a to b copies the reference value. Both locals now refer to the same Box.', groups: [frame(['args → String[]', 'a → Box @1', 'b → Box @1'], 2), {...heap(7), changed: undefined}]},
    {line: 8, title: 'Call bump', explanation: 'The call creates a frame and passes a copy of the reference. target points to the shared Box.', groups: [bump(['target → Box @1'], 0), frame(['args → String[]', 'a → Box @1', 'b → Box @1']), {...heap(7), changed: undefined}]},
    {line: 9, title: 'Mutate the object', explanation: 'Writing via target changes the Box. Every reference to that Box now sees 8.', groups: [bump(['target → Box @1']), frame(['args → String[]', 'a → Box @1', 'b → Box @1']), heap(8)]},
    {line: 10, title: 'Return to main', explanation: 'The bump frame is discarded at return. The Box is still reachable through the caller’s locals.', groups: [frame(['args → String[]', 'a → Box @1', 'b → Box @1']), {...heap(8), changed: undefined}]},
    {line: 5, title: 'Read the same object', explanation: 'The value read through a is 8, so the program prints 8.', groups: [frame(['args → String[]', 'a → Box @1', 'b → Box @1']), {...heap(8), changed: undefined}, {title: 'Output', items: ['8'], changed: 0}]},
  ],
}

const slot = (index: number, items: string[], changed?: number): Group => ({title: 'Bucket ' + index, items, changed})
const collide = bucketIndex('Aa', 16)
const other = bucketIndex('Ao', 16)
const map: Lesson = {
  name: 'HashMap',
  subtitle: 'Trace a collision and a lookup.',
  scope: 'OpenJDK 21 HashMap with an allocated capacity of 16. Only the touched buckets are shown. The example stays a short list and skips resizing, tree bins, and iteration order.',
  source: 'https://github.com/openjdk/jdk21u/blob/master/src/java.base/share/classes/java/util/HashMap.java',
  code: ['var map = new HashMap<String, Integer>();', 'map.put("Aa", 10);', 'map.put("BB", 20);', 'map.put("Ao", 30);', 'int value = map.get("BB");', 'map.put("Aa", 99);'],
  steps: [
    {line: 1, title: 'Create the map', explanation: 'The default constructor defers table allocation until the first insertion.', groups: [{title: 'Table', items: ['Unallocated']}]},
    {line: 2, title: 'Insert the first key', explanation: 'Aa has hash 2112. After spreading, the low four bits select bucket 0 of the new 16-slot table.', groups: [slot(collide, ['Aa → 10'], 0), slot(other, ['Empty'])]},
    {line: 3, title: 'Follow the collision', explanation: 'BB has the same hash, but it is a different string. After the equality check, append it to this bucket’s list.', groups: [slot(collide, ['Aa → 10', 'BB → 20'], 1), slot(other, ['Empty'])]},
    {line: 4, title: 'Insert into a different bucket', explanation: 'Ao has hash ' + javaHash('Ao') + '. Its spread hash selects bucket ' + other + '.', groups: [slot(collide, ['Aa → 10', 'BB → 20']), slot(other, ['Ao → 30'], 0)]},
    {line: 5, title: 'Find BB', explanation: 'Lookup checks the hash and equality of the nodes in bucket 0. It skips Aa and returns 20 from BB.', groups: [slot(collide, ['Aa → 10', 'BB → 20'], 1), slot(other, ['Ao → 30']), {title: 'Result', items: ['value = 20'], changed: 0}]},
    {line: 6, title: 'Replace an existing value', explanation: 'The matching Aa node is updated in place. The number of entries stays at three.', groups: [slot(collide, ['Aa → 99', 'BB → 20'], 0), slot(other, ['Ao → 30'])]},
  ],
}

const roots = (items: string[], changed?: number): Group => ({title: 'Reachable from root', items, changed})
const region = (title: string, items: string[], changed?: number): Group => ({title, items, changed})
const gc: Lesson = {
  name: 'Generational GC',
  subtitle: 'See what survives young collections.',
  scope: 'HotSpot G1 in JDK 21 uses regions with Eden, Survivor, or Old roles. Collection markers here are scripted teaching events. Promotion at the second young collection is illustrative. Real thresholds, region selection, and collection timing vary.',
  source: 'https://docs.oracle.com/en/java/javase/21/gctuning/garbage-first-g1-garbage-collector1.html',
  code: ['Box kept = new Box(1);', 'Box temp = new Box(2);', 'temp = null;', '// Young collection A (model event)', '// Young collection B (model event)', 'kept = null;', '// Reclaim an old region (model event)'],
  steps: [
    {line: 1, title: 'Allocate in Eden', explanation: 'This small object is allocated in Eden. The kept local is modeled as a root reference.', groups: [roots(['kept → Box @1'], 0), region('Eden', ['Box @1'], 0), region('Survivor', ['Empty']), region('Old', ['Empty'])]},
    {line: 2, title: 'Allocate a short-lived object', explanation: 'temp points to a second Box in Eden. Both objects are reachable.', groups: [roots(['kept → Box @1', 'temp → Box @2'], 1), region('Eden', ['Box @1', 'Box @2'], 1), region('Survivor', ['Empty']), region('Old', ['Empty'])]},
    {line: 3, title: 'Lose a reference', explanation: 'Box @2 becomes unreachable in this example. The assignment itself does not reclaim its memory.', groups: [roots(['kept → Box @1', 'temp → null'], 1), region('Eden', ['Box @1', 'Box @2 · unreachable'], 1), region('Survivor', ['Empty']), region('Old', ['Empty'])]},
    {line: 4, title: 'Evacuate the live object', explanation: 'The young collection moves live Box @1 to a survivor region. The unreachable Box @2 is left behind when Eden space is reclaimed.', groups: [roots(['kept → Box @1']), region('Eden', ['Reclaimed'], 0), region('Survivor', ['Box @1 · age 1'], 0), region('Old', ['Empty'])]},
    {line: 5, title: 'Promote a survivor', explanation: 'Box @1 is still live. At this model’s promotion threshold it moves to an old region.', groups: [roots(['kept → Box @1']), region('Eden', ['Empty']), region('Survivor', ['Empty'], 0), region('Old', ['Box @1'], 0)]},
    {line: 6, title: 'Leave garbage in Old', explanation: 'With the last reference cleared, Box @1 is unreachable and takes space until G1 reclaims its region.', groups: [roots(['kept → null'], 0), region('Eden', ['Empty']), region('Survivor', ['Empty']), region('Old', ['Box @1 · unreachable'], 0)]},
    {line: 7, title: 'Recover the space', explanation: 'G1 can reclaim empty old regions after marking. This final event assumes the depicted old region has no remaining live objects.', groups: [roots(['kept → null']), region('Eden', ['Empty']), region('Survivor', ['Empty']), region('Old', ['Reclaimed'], 0)]},
  ],
}

export const lessons = [stack, map, gc]

