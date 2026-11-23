import { Trace, ref } from './engine.ts'
import type { Lesson } from './engine.ts'

const JVMS = 'https://docs.oracle.com/javase/specs/jvms/se25/html/jvms-2.html'
const API = 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/lang/'

function values(): Lesson {
  const t = new Trace(`
    void main() {
        int x = 5;
        int y = x;
        y++;
        int[] a = {1, 2};
        int[] b = a;
        b[0] = 9;
        reset(a);
        IO.println(x + " " + y + " " + a[0]);
    }

    void reset(int[] arr) {
        arr = new int[2];
        arr[0] = 7;
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'Java 25 runs this compact source file by calling main(). The call gets a stack frame that will hold its local variables.')
  t.set('x', 5).step('int x = 5', 'A primitive lives in the frame', 'x is an int, so the number 5 is stored directly in the frame. Nothing is allocated on the heap.')
  t.set('y', 5).step('int y = x', 'Assignment copies the value', 'y gets its own copy of 5. x and y are now two independent slots.')
  t.set('y', 6).step('y++', 'Change the copy', 'Incrementing y changes only y. x still holds 5.')
  t.alloc('@1', 'int[]', [1, 2]).set('a', ref('@1')).step('int[] a = {1, 2}', 'Arrays are objects', 'The array is allocated on the heap. The local a holds a reference (an arrow), not the elements themselves.')
  t.set('b', ref('@1')).step('int[] b = a', 'Copy a reference', 'Copying a reference still copies a value, but that value is an arrow. a and b point at the same array.')
  t.put('@1', 0, 9).step('b[0] = 9', 'Write through one reference', 'Writing through b changes the shared array, so a sees 9 as well.')
  t.call('reset()', { arr: ref('@1') }).step('void reset', 'Pass by value', 'Java always passes arguments by value. For a reference, the value is the arrow itself, so arr starts out pointing at the same array.')
  t.alloc('@2', 'int[]', [0, 0], { note: 'new array' }).set('arr', ref('@2')).step('arr = new int[2]', 'Reassign the parameter', 'arr now points at a brand-new array. The caller’s a is untouched: only reset’s copy of the arrow moved.')
  t.put('@2', 0, 7).step('arr[0] = 7', 'Write to the new array', 'This write goes to the new array that only reset can see.')
  t.ret().tone('@2', 'garbage', 'unreachable').step(15, 'Return', 'The reset frame is popped. Nothing refers to the new array any more, so it becomes garbage.', {
    question: 'What does the println on line 9 print?',
    options: ['5 6 9', '5 6 7', '6 6 9', '5 5 1'],
    answer: 0,
    why: 'x kept 5, y became 6, and a still points at the array whose first element was set to 9. reset only moved its own copy of the reference.',
  })
  t.out('5 6 9').step('IO.println', 'Print', 'Primitives were copied, the array was shared, and reassigning a parameter never reaches the caller.')
  return {
    id: 'values-and-references', title: 'Values vs references', track: 'Memory model', level: 'Beginner', glyph: '=',
    summary: 'Why int copies but arrays share, and why Java is always pass-by-value.',
    code: t.code, steps: t.steps,
    simplifies: 'Frames are shown as named variables; the real JVM uses numbered local-variable slots and an operand stack. Object identities like @1 are labels for this diagram, not memory addresses. The implicit class instance of a compact source file is omitted.',
    reference: { label: 'JVMS 25 §2.5–2.6 Runtime data areas and frames', url: JVMS },
  }
}

function stackHeap(): Lesson {
  const t = new Trace(`
    class Box {
        int value;
        Box(int value) { this.value = value; }
    }

    void main() {
        Box a = new Box(7);
        Box b = a;
        bump(b);
        IO.println(a.value);
    }

    void bump(Box target) {
        target.value++;
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'main gets a frame. The Box class describes objects that will live on the heap.')
  t.alloc('@1', 'Box', { value: 0 }, { note: 'fields start at 0' }).step('Box a = new Box(7)', '`new` allocates first', 'new reserves memory for a Box and sets every field to its default value (0 for int) before any constructor code runs.')
  t.call('Box(int)', { this: ref('@1'), value: 7 }).step('Box(int value)', 'Run the constructor', 'The constructor is a method call with its own frame. this points at the new object, and the parameter value is 7.')
  t.put('@1', 'value', 7).step('Box(int value)', 'Initialise the field', 'this.value = value copies 7 from the parameter into the object’s field.')
  t.ret().set('a', ref('@1')).tone('@1', undefined, '').step('Box a = new Box(7)', 'Store the reference', 'The constructor frame is gone. The expression new Box(7) evaluates to a reference, which is stored in a.')
  t.set('b', ref('@1')).step('Box b = a', 'Two names, one object', 'b receives a copy of the reference. There is still only one Box.')
  t.call('bump()', { target: ref('@1') }).step('void bump', 'Call bump', 'bump gets a new frame on top of main. Its parameter target is a third reference to the same Box.')
  t.put('@1', 'value', 8).step('target.value++', 'Mutate the shared object', 'target.value++ reads 7, adds 1 and writes 8 back into the Box itself.', {
    question: 'After bump returns, what will a.value be?',
    options: ['8', '7', '0', 'It depends on b'],
    answer: 0,
    why: 'a, b and target all point at the same Box, so the change made through target is visible through a.',
  })
  t.ret().step(15, 'Return to main', 'The bump frame is popped and target disappears, but the Box is still reachable from a and b.')
  t.out('8').step('IO.println(a.value)', 'Print', 'Reading through a sees the mutation: the program prints 8.')
  return {
    id: 'stack-and-heap', title: 'Stack & heap', track: 'Memory model', level: 'Beginner', glyph: '⇅',
    summary: 'Follow one object through new, a constructor and a method that mutates it.',
    code: t.code, steps: t.steps,
    simplifies: 'Object headers, alignment and the exact allocation path (TLABs) are omitted. Since JDK 25 HotSpot can also use compact 8-byte object headers (JEP 519), which this diagram does not show.',
    reference: { label: 'JVMS 25 §2.5 Run-time data areas', url: JVMS },
  }
}

function strings(): Lesson {
  const t = new Trace(`
    void main() {
        String a = "java";
        String b = "java";
        String c = new String("java");
        IO.println(a == b);
        IO.println(a == c);
        IO.println(a.equals(c));
        String d = a.toUpperCase();
        IO.println(a + " " + d);
    }
  `, { regions: [{ name: 'String pool', hint: 'interned literals' }, 'Heap'] })
  t.call('main()').step('void main()', 'Enter main', 'String is a class, so every String value is an object on the heap. Literals get special treatment.')
  t.alloc('@1', 'String', { value: '"java"' }, { region: 'String pool', note: 'interned' }).set('a', ref('@1'))
    .step('String a = "java"', 'A literal is interned', 'The literal "java" resolves to one shared String in the string pool. a points at it.')
  t.set('b', ref('@1')).step('String b = "java"', 'Same literal, same object', 'The same literal anywhere in the program resolves to the same pooled object, so b gets the identical reference.')
  t.alloc('@2', 'String', { value: '"java"' }, { note: 'new object' }).set('c', ref('@2'))
    .step('String c = new String("java")', '`new` always makes a new object', 'new String(...) creates a separate String with the same characters. c points somewhere else.', {
      question: 'What do lines 5, 6 and 7 print?',
      options: ['true, false, true', 'true, true, true', 'false, false, true', 'true, false, false'],
      answer: 0,
      why: '== compares references: a and b share the pooled object, c does not. equals() compares the characters, which are the same.',
    })
  t.out('true').step('IO.println(a == b)', '== compares references', 'a and b hold the same arrow, so a == b is true.')
  t.out('false').step('IO.println(a == c)', 'Different objects', 'c is a different object, even though its text is identical, so a == c is false.')
  t.out('true').step('IO.println(a.equals(c))', 'equals() compares content', 'String.equals compares the characters, so this is true. Always use equals() for strings.')
  t.alloc('@3', 'String', { value: '"JAVA"' }).set('d', ref('@3'))
    .step('String d = a.toUpperCase()', 'Strings are immutable', 'toUpperCase cannot change @1. It returns a brand-new String, and a still reads "java".')
  t.out('java JAVA').step('IO.println(a + " " + d)', 'Concatenation builds another String', 'a + " " + d creates a new String for the output. None of the existing strings changed.')
  return {
    id: 'string-pool', title: 'Strings & the pool', track: 'Memory model', level: 'Beginner', glyph: '“',
    summary: 'Interned literals, new String(), == vs equals() and immutability.',
    code: t.code, steps: t.steps,
    simplifies: 'Since JDK 9 a String stores its characters in a byte[] (compact strings) and new String("java") shares that array with the literal. The pool lives on the heap; the temporary String built for line 9 is not drawn.',
    reference: { label: 'java.lang.String (Java SE 25)', url: API + 'String.html' },
  }
}

function arrays(): Lesson {
  const t = new Trace(`
    void main() {
        int[] scores = new int[3];
        scores[1] = 42;
        int[][] grid = new int[2][];
        grid[0] = new int[]{1, 2, 3};
        grid[1] = scores;
        grid[1][2] = 7;
        IO.println(scores[2] + " " + grid.length);
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'Arrays are objects with a fixed length and numbered slots.')
  t.alloc('@1', 'int[3]', [0, 0, 0], { note: 'defaults to 0' }).set('scores', ref('@1'))
    .step('int[] scores = new int[3]', 'Allocate an int array', 'new int[3] creates three int slots, each set to the default value 0.')
  t.put('@1', 1, 42).step('scores[1] = 42', 'Index from zero', 'Index 1 is the second slot. Indexes run from 0 to length − 1; anything else throws ArrayIndexOutOfBoundsException.')
  t.alloc('@2', 'int[2][]', [null, null], { note: 'rows not created yet' }).set('grid', ref('@2'))
    .step('int[][] grid = new int[2][]', 'A 2D array is an array of arrays', 'Java has no true 2D arrays. grid is an array of two references to int[] rows, and both start as null.')
  t.alloc('@3', 'int[3]', [1, 2, 3]).put('@2', 0, ref('@3'))
    .step('grid[0] = new int[]{1, 2, 3}', 'Create the first row', 'A new int[3] is created and its reference is stored in grid[0].')
  t.put('@2', 1, ref('@1')).step('grid[1] = scores', 'Rows can be shared', 'grid[1] now points at the scores array. Rows may have different lengths (a jagged array) or even be shared.')
  t.put('@1', 2, 7).step('grid[1][2] = 7', 'Write through the grid', 'grid[1] leads to scores, so this writes 7 into scores[2].', {
    question: 'What does line 8 print?',
    options: ['7 2', '0 2', '7 3', '0 3'],
    answer: 0,
    why: 'grid[1] is the scores array, so scores[2] became 7. grid.length is the number of rows, 2.',
  })
  t.out('7 2').step('IO.println', 'Print', 'scores[2] is 7, and grid.length counts the outer array’s slots: 2.')
  return {
    id: 'arrays', title: 'Arrays & 2D arrays', track: 'Memory model', level: 'Beginner', glyph: '[]',
    summary: 'Default values, zero-based indexes and why int[][] is an array of arrays.',
    code: t.code, steps: t.steps,
    simplifies: 'Array headers store the length and element type; they are shown here only as the type label.',
    reference: { label: 'JLS 25 §10 Arrays', url: 'https://docs.oracle.com/javase/specs/jls/se25/html/jls-10.html' },
  }
}

function integerCache(): Lesson {
  const t = new Trace(`
    void main() {
        Integer a = 127;
        Integer b = 127;
        Integer c = 128;
        Integer d = 128;
        IO.println(a == b);
        IO.println(c == d);
        IO.println(c.equals(d));
        int sum = c + d;
    }
  `, { regions: [{ name: 'Integer cache', hint: '−128 … 127' }, 'Heap'] })
  t.call('main()').step('void main()', 'Enter main', 'Integer is a class that wraps an int. Converting between the two happens automatically.')
  t.alloc('@127', 'Integer', { value: 127 }, { region: 'Integer cache', note: '1 of 256 cached' })
    .set('a', ref('@127'))
    .panel('Compiler rewrites', ['Integer a = Integer.valueOf(127);'])
    .step('Integer a = 127', 'Autoboxing calls valueOf', 'The compiler turns the int literal into Integer.valueOf(127). Values from −128 to 127 come from a cache of pre-built objects.')
  t.set('b', ref('@127')).panel('Compiler rewrites', ['Integer b = Integer.valueOf(127);'])
    .step('Integer b = 127', 'Cached: same object', 'valueOf(127) returns the same cached Integer again.')
  t.alloc('@1', 'Integer', { value: 128 }).set('c', ref('@1')).panel('Compiler rewrites', ['Integer c = Integer.valueOf(128);'])
    .step('Integer c = 128', 'Outside the cache', '128 is above the cache range, so valueOf creates a new Integer.')
  t.alloc('@2', 'Integer', { value: 128 }).set('d', ref('@2')).panel('Compiler rewrites', ['Integer d = Integer.valueOf(128);'])
    .step('Integer d = 128', 'Another new object', 'A second call creates a second, separate Integer holding 128.', {
      question: 'What do lines 6, 7 and 8 print?',
      options: ['true, false, true', 'true, true, true', 'false, false, true', 'true, false, false'],
      answer: 0,
      why: 'a and b are the same cached object. c and d are two different objects, so == is false, but equals() compares the int values.',
    })
  t.out('true').unpanel('Compiler rewrites').step('IO.println(a == b)', 'Same cached object', '== compares references, and both point at the cached 127.')
  t.out('false').step('IO.println(c == d)', 'The classic bug', 'Two different Integer objects: == is false even though both hold 128.')
  t.out('true').step('IO.println(c.equals(d))', 'Compare values with equals()', 'equals() compares the wrapped ints, so it is true.')
  t.set('sum', 256).panel('Compiler rewrites', ['int sum = c.intValue() + d.intValue();'])
    .step('int sum = c + d', 'Unboxing', 'Arithmetic unboxes both sides back to int. If c were null this line would throw a NullPointerException.')
  return {
    id: 'integer-cache', title: 'Autoboxing & the Integer cache', track: 'Memory model', level: 'Intermediate', glyph: '⧉',
    summary: 'Why Integer 127 == 127 but 128 != 128, and what the compiler inserts for you.',
    code: t.code, steps: t.steps,
    simplifies: 'Only one of the 256 cached objects is drawn. The upper bound can be raised with -XX:AutoBoxCacheMax. javac always boxes through valueOf, and JLS §5.1.7 guarantees the same object for −128…127; the Integer constructors that bypass the cache are deprecated for removal.',
    reference: { label: 'Integer.valueOf (Java SE 25)', url: API + 'Integer.html#valueOf(int)' },
  }
}

export const memoryLessons = [values(), stackHeap(), strings(), arrays(), integerCache()]
