import { Trace, ref, javaHash, bucketIndex } from './engine.ts'
import type { Lesson, Val } from './engine.ts'

const UTIL = 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/'
const hex = (n: number) => '0x' + (n >>> 0).toString(16)

function arrayList(): Lesson {
  const t = new Trace(`
    void main() {
        var list = new ArrayList<String>();
        list.add("a");
        for (int i = 0; i < 9; i++) list.add("x" + i);
        list.add("k");
        list.add(0, "z");
        IO.println(list.size() + " " + list.get(1));
    }
  `)
  const nulls = (n: number): Val[] => Array.from({ length: n }, () => null)
  const xs = Array.from({ length: 9 }, (_, i) => `"x${i}"`)
  t.call('main()').step('void main()', 'Enter main', 'An ArrayList is an object that manages an ordinary array for you.')
  t.alloc('@e', 'Object[0]', [], { note: 'shared empty array' })
    .alloc('@1', 'ArrayList', { size: 0, elementData: ref('@e') }).set('list', ref('@1'))
    .step('var list = new ArrayList<String>()', 'Start empty', 'The no-argument constructor does not allocate yet. elementData points at a shared, empty array constant.')
  t.drop('@e').alloc('@2', 'Object[10]', ['"a"', ...nulls(9)]).put('@1', 'elementData', ref('@2')).put('@1', 'size', 1)
    .panel('Capacity', ['capacity 10', 'size 1'])
    .step('list.add("a")', 'First add allocates 10 slots', 'On the first add the list grows to the default capacity of 10 and stores "a" in slot 0.')
  t.fill('@2', ['"a"', ...xs]).put('@1', 'size', 10).panel('Capacity', ['capacity 10', 'size 10 — full'])
    .step('for (int i = 0', 'Fill it up', 'Nine more adds use the remaining slots. Each add is just an array write: O(1).', {
      question: 'The array is full. What happens on the next add?',
      options: ['A new array of 15 is created and the 10 elements are copied', 'A new array of 20 is created', 'The array grows to 11', 'add throws an exception'],
      answer: 0,
      why: 'ArrayList grows by half its current capacity: 10 + (10 >> 1) = 15. The old elements are copied with Arrays.copyOf.',
    })
  t.alloc('@3', 'Object[15]', ['"a"', ...xs, '"k"', ...nulls(4)]).put('@1', 'elementData', ref('@3')).put('@1', 'size', 11)
    .tone('@2', 'garbage', 'old array')
    .panel('Capacity', ['grow: 10 + (10 >> 1) = 15', 'size 11'])
    .step('list.add("k")', 'Grow by 1.5×', 'A bigger array is allocated, the 10 elements are copied over and "k" goes in slot 10. The old array is now garbage. Growing is O(n), but it happens rarely, so add is O(1) on average.')
  t.drop('@2').fill('@3', ['"z"', '"a"', ...xs, '"k"', ...nulls(3)]).put('@1', 'size', 12)
    .panel('Capacity', ['capacity 15', 'size 12', 'shifted 11 elements right'])
    .step('list.add(0, "z")', 'Insert at the front', 'Inserting at index 0 shifts every element one slot to the right with System.arraycopy. That is O(n) work for each insert at the front.')
  t.out('12 a').step('IO.println', 'Print', 'size() is 12 and get(1) is "a" because "z" pushed it along. get(i) is a direct array read: O(1).')
  return {
    id: 'arraylist-growth', title: 'ArrayList growth', track: 'Collections', level: 'Beginner', glyph: '▤',
    summary: 'Watch the backing array start empty, grow by 1.5× and shift on insert.',
    code: t.code, steps: t.steps,
    simplifies: 'Strings are drawn inline in the slots instead of as separate heap objects. The real list also has a modCount field used to detect concurrent modification.',
    reference: { label: 'java.util.ArrayList (Java SE 25)', url: UTIL + 'ArrayList.html' },
  }
}

function linkedList(): Lesson {
  const t = new Trace(`
    void main() {
        var list = new LinkedList<String>();
        list.add("a");
        list.add("c");
        list.add(1, "b");
        String mid = list.get(1);
        IO.println(list + " " + mid);
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'A LinkedList is a chain of small Node objects, each pointing to its neighbours.')
  t.alloc('@1', 'LinkedList', { size: 0, first: null, last: null }).set('list', ref('@1'))
    .step('var list = new LinkedList<String>()', 'An empty list', 'The list only tracks the first node, the last node and a size. No array at all.')
  t.alloc('@n1', 'Node', { item: '"a"', prev: null, next: null })
    .put('@1', 'first', ref('@n1')).put('@1', 'last', ref('@n1')).put('@1', 'size', 1)
    .step('list.add("a")', 'One node', 'Adding allocates a Node. With a single node, first and last both point at it.')
  t.alloc('@n2', 'Node', { item: '"c"', prev: ref('@n1'), next: null })
    .put('@n1', 'next', ref('@n2')).put('@1', 'last', ref('@n2')).put('@1', 'size', 2)
    .step('list.add("c")', 'Link at the end', 'add appends: the new node’s prev points back, the old last node’s next points forward, and last moves. O(1).')
  t.alloc('@n3', 'Node', { item: '"b"', prev: ref('@n1'), next: ref('@n2') })
    .put('@n1', 'next', ref('@n3')).put('@n2', 'prev', ref('@n3')).put('@1', 'size', 3)
    .panel('Finding index 1', ['1 < size >> 1 (= 1)? no → walk from last', 'last is "c" at index 1 → insert before it'])
    .step('list.add(1, "b")', 'Insert by relinking', 'No elements move. The list finds the node at index 1, then rewires four pointers to splice "b" in. The search is the expensive part.', {
      question: 'What does line 7 print?',
      options: ['[a, b, c] b', '[a, c, b] c', '[b, a, c] a', '[a, b, c] c'],
      answer: 0,
      why: 'add(1, "b") inserted before the node at index 1, giving a, b, c. get(1) walks to the second node, "b".',
    })
  t.set('mid', '"b"').panel('Finding index 1', ['1 < 3 >> 1 (= 1)? no → start at last', 'last → "c" (index 2)', 'prev → "b" (index 1)'])
    .step('String mid = list.get(1)', 'get(i) walks the chain', 'There is no index math. get starts from whichever end is closer and follows pointers one node at a time: O(n).')
  t.out('[a, b, c] b').panel('Rule of thumb', ['ArrayList: get(i) O(1), insert in middle O(n) shift', 'LinkedList: get(i) O(n) walk, insert at a known node O(1)', 'In practice ArrayList (or ArrayDeque) is usually faster'])
    .unpanel('Finding index 1')
    .step('IO.println', 'Print', 'The list prints its items in order. Each node also costs an extra object, which is why ArrayList wins most real workloads.')
  return {
    id: 'linkedlist', title: 'LinkedList vs ArrayList', track: 'Collections', level: 'Intermediate', glyph: '⛓',
    summary: 'Nodes, prev/next pointers, and why get(i) has to walk.',
    code: t.code, steps: t.steps,
    simplifies: 'Strings are drawn inline as node items. LinkedList also implements Deque, with addFirst/removeLast, which this lesson does not cover.',
    reference: { label: 'java.util.LinkedList (Java SE 25)', url: UTIL + 'LinkedList.html' },
  }
}

function hashMap(): Lesson {
  const t = new Trace(`
    void main() {
        var map = new HashMap<String, Integer>();
        map.put("Aa", 10);
        map.put("BB", 20);
        map.put("Ao", 30);
        int v = map.get("BB");
        map.put("Aa", 99);
        IO.println(map.size() + " " + v);
    }
  `)
  const ha = javaHash('Aa'), hb = javaHash('BB'), ho = javaHash('Ao')
  const ia = bucketIndex(ha, 16), ib = bucketIndex(hb, 16), io = bucketIndex(ho, 16)
  const table: Val[] = Array.from({ length: 16 }, () => null)
  t.call('main()').step('void main()', 'Enter main', 'A HashMap stores entries in an array of buckets. A key’s hash code decides which bucket it goes into.')
  t.alloc('@1', 'HashMap', { size: 0, threshold: 0, table: null }).set('map', ref('@1'))
    .step('var map = new HashMap<String, Integer>()', 'Lazy table', 'The constructor only sets up fields. The bucket array is created on the first put.')
  t.alloc('@t', 'Node[16]', table).alloc('@a', 'Node', { hash: ha, key: '"Aa"', value: 10, next: null })
    .put('@t', ia, ref('@a')).put('@1', 'table', ref('@t')).put('@1', 'size', 1).put('@1', 'threshold', 12)
    .panel('Hashing "Aa"', [`hashCode() = ${ha}`, `spread: h ^ (h >>> 16) = ${ha ^ (ha >>> 16)}`, `index = spread & 15 = ${ia}`])
    .step('map.put("Aa", 10)', 'Hash → bucket', `The first put allocates 16 buckets. "Aa".hashCode() is ${ha}; mixing the high bits in and masking with 15 picks bucket ${ia}. threshold is 16 × 0.75 = 12.`)
  t.alloc('@b', 'Node', { hash: hb, key: '"BB"', value: 20, next: null }).put('@a', 'next', ref('@b')).put('@1', 'size', 2)
    .panel('Hashing "BB"', [`hashCode() = ${hb}  ← same as "Aa"!`, `index = ${ib}`, 'bucket taken → compare keys: "Aa".equals("BB") is false', 'append to the bucket’s chain'])
    .unpanel('Hashing "Aa"')
    .step('map.put("BB", 20)', 'A collision', `"BB" has exactly the same hash code as "Aa" (${hb}), so it lands in bucket ${ib} too. The map checks equals(), sees a different key and chains a new node.`)
  t.alloc('@o', 'Node', { hash: ho, key: '"Ao"', value: 30, next: null }).put('@t', io, ref('@o')).put('@1', 'size', 3)
    .panel('Hashing "Ao"', [`hashCode() = ${ho}`, `index = ${ho} & 15 = ${io}`])
    .unpanel('Hashing "BB"')
    .step('map.put("Ao", 30)', 'A different bucket', `"Ao" hashes to ${ho}, which selects bucket ${io}.`)
  t.set('v', 20).panel('Lookup "BB"', [`hash ${hb} → bucket ${ib}`, 'node "Aa": hash matches, equals → false, follow next', 'node "BB": equals → true → return 20'])
    .unpanel('Hashing "Ao"')
    .step('int v = map.get("BB")', 'Lookup walks one bucket', 'get computes the same bucket and walks only that chain, checking hash then equals(). That is why lookups are O(1) on average.')
  t.put('@a', 'value', 99).unpanel('Lookup "BB"').panel('Replace', ['bucket 0 → "Aa" equals "Aa" → overwrite value', 'size stays 3'])
    .step('map.put("Aa", 99)', 'Replace an existing key', 'put finds the matching key and overwrites its value in place. No new node, and size stays 3.', {
      question: 'What does line 8 print?',
      options: ['3 20', '4 20', '3 99', '4 99'],
      answer: 0,
      why: 'Putting "Aa" again replaced its value instead of adding an entry, so size is 3. v was read earlier as 20.',
    })
  t.out('3 20').unpanel('Replace').panel('Later on', ['size > threshold (12) → table doubles to 32 and nodes are split', 'a bucket already holding 8 nodes gets another → red-black tree', '(only if the table has ≥ 64 buckets; smaller tables resize instead)', 'a tree bin shrinks back to a list at ≤ 6 nodes', 'so even bad hashes stay O(log n)'])
    .step('IO.println', 'Print', 'The map holds three entries. Resizing and tree bins kick in as it fills up.')
  return {
    id: 'hashmap', title: 'HashMap internals', track: 'Collections', level: 'Intermediate', glyph: '#',
    summary: 'Hash codes, bucket indexes, a real collision, lookups and replacement.',
    code: t.code, steps: t.steps,
    simplifies: 'Values are drawn inline instead of as Integer objects, and keys as text instead of String references. The hash codes and bucket indexes are the real ones OpenJDK computes.',
    reference: { label: 'java.util.HashMap (Java SE 25)', url: UTIL + 'HashMap.html' },
  }
}

function equalsHashCode(): Lesson {
  const t = new Trace(`
    class Point {
        final int x, y;
        Point(int x, int y) { this.x = x; this.y = y; }
    }

    record P(int x, int y) {}

    void main() {
        var set = new HashSet<Point>();
        set.add(new Point(1, 2));
        IO.println(set.contains(new Point(1, 2)));
        var set2 = new HashSet<P>();
        set2.add(new P(1, 2));
        IO.println(set2.contains(new P(1, 2)));
    }
  `)
  const id1 = 0x1b6d3586, id2 = 0x4554617c
  const rec = (0 * 31 + 1) * 31 + 2
  t.call('main()').step('void main()', 'Enter main', 'Hash-based collections need two methods to agree: equal objects must have equal hash codes.')
  t.alloc('@s', 'HashSet<Point>', { size: 0 }).set('set', ref('@s'))
    .step('var set = new HashSet<Point>()', 'A HashSet', 'A HashSet is a HashMap underneath. It uses hashCode() to pick a bucket, then equals() inside it.')
  t.alloc('@1', 'Point', { x: 1, y: 2 }).put('@s', 'size', 1).put('@s', `bucket ${bucketIndex(id1, 16)}`, ref('@1'))
    .panel('hashCode()', ['Point does not override hashCode()', `Object.hashCode() → identity hash, e.g. ${hex(id1)}`, `→ bucket ${bucketIndex(id1, 16)}`])
    .step('set.add(new Point(1, 2))', 'Identity hash', 'Point inherits hashCode() and equals() from Object, which are based on object identity, not on x and y.', {
      question: 'Will contains(new Point(1, 2)) on the next line be true?',
      options: ['No: the new Point gets a different identity hash', 'Yes: x and y are equal', 'Yes: HashSet compares fields', 'It throws an exception'],
      answer: 0,
      why: 'Without overriding hashCode(), each Point has its own identity hash, so the lookup searches a different bucket and never finds the first Point.',
    })
  t.alloc('@2', 'Point', { x: 1, y: 2 })
    .panel('hashCode()', [`new Point → identity hash, e.g. ${hex(id2)}`, `→ bucket ${bucketIndex(id2, 16)}, which is empty`, 'equals() is never even called'])
    .step('IO.println(set.contains(new Point(1, 2)))', 'Look in the wrong bucket', `The second Point has a different identity hash, so contains looks in bucket ${bucketIndex(id2, 16)} and finds nothing.`)
  t.out('false').tone('@2', 'garbage', 'temporary')
    .step('IO.println(set.contains(new Point(1, 2)))', 'false', 'Equal-looking objects are “lost” in the set. This bug appears whenever equals/hashCode are missing or inconsistent.')
  t.drop('@2').alloc('@s2', 'HashSet<P>', { size: 0 }).set('set2', ref('@s2')).unpanel('hashCode()')
    .step('var set2 = new HashSet<P>()', 'Try a record', 'A record automatically gets equals(), hashCode() and toString() built from its components.')
  t.alloc('@3', 'P', { x: 1, y: 2 }).put('@s2', 'size', 1).put('@s2', `bucket ${bucketIndex(rec, 16)}`, ref('@3'))
    .panel('hashCode()', ['record hashCode() combines x and y', `for P(1, 2) this JDK gives ${rec}`, `→ bucket ${bucketIndex(rec, 16)}`])
    .step('set2.add(new P(1, 2))', 'Value-based hash', 'The hash depends only on x and y, so every P(1, 2) lands in the same bucket.')
  t.alloc('@4', 'P', { x: 1, y: 2 })
    .panel('hashCode()', [`new P(1, 2) → ${rec} → bucket ${bucketIndex(rec, 16)}`, 'equals(@3): x == x and y == y → true'])
    .step('IO.println(set2.contains(new P(1, 2)))', 'Same bucket, equals() matches', 'The lookup lands in the right bucket and equals() compares the components.')
  t.out('true').tone('@4', 'garbage', 'temporary')
    .step('IO.println(set2.contains(new P(1, 2)))', 'true', 'With a record (or a correct equals/hashCode pair) equal values are found.')
  return {
    id: 'equals-hashcode', title: 'equals() & hashCode()', track: 'Collections', level: 'Intermediate', glyph: '≡',
    summary: 'Why a HashSet “loses” objects without hashCode(), and how records fix it.',
    code: t.code, steps: t.steps,
    simplifies: 'Identity hash values are examples; the JVM generates them. A record’s exact hashCode formula is unspecified, the value shown is what current OpenJDK returns. The set’s internal HashMap is collapsed into bucket fields.',
    reference: { label: 'Object.hashCode contract (Java SE 25)', url: 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/Object.html#hashCode()' },
  }
}

export const collectionLessons = [arrayList(), linkedList(), hashMap(), equalsHashCode()]
