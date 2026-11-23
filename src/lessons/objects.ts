import { Trace, ref } from './engine.ts'
import type { Lesson } from './engine.ts'

const JLS = 'https://docs.oracle.com/javase/specs/jls/se25/html/'

function dispatch(): Lesson {
  const t = new Trace(`
    class Animal {
        String sound() { return "..."; }
        String speak() { return name() + " says " + sound(); }
        String name() { return "animal"; }
    }

    class Dog extends Animal {
        @Override String sound() { return "Woof"; }
        @Override String name() { return "Dog"; }
    }

    void main() {
        Animal pet = new Dog();
        IO.println(pet.speak());
    }
  `, { regions: [{ name: 'Class metadata', hint: 'method tables' }, 'Heap'] })
  t.alloc('Animal', 'class Animal', { 'sound()': 'Animal.sound', 'speak()': 'Animal.speak', 'name()': 'Animal.name' }, { region: 'Class metadata' })
    .alloc('Dog', 'class Dog', { super: ref('Animal'), 'sound()': 'Dog.sound', 'speak()': 'Animal.speak', 'name()': 'Dog.name' }, { region: 'Class metadata', note: 'speak() inherited' })
  t.call('main()').step('void main()', 'Classes are loaded', 'Each class has a method table. Dog’s table starts as a copy of Animal’s, then its overrides replace the matching entries.')
  t.alloc('@1', 'Dog', { class: ref('Dog') }, { note: 'header → class' }).set('pet', ref('@1'))
    .step('Animal pet = new Dog()', 'Static vs runtime type', 'The variable’s static type is Animal, but the object is a Dog. Every object header points at its runtime class.')
  t.call('speak()', { this: ref('@1') })
    .panel('Dispatch', ['pet.speak() → invokevirtual Animal.speak', 'follow @1 → class Dog → speak() slot', '= Animal.speak (inherited)'])
    .step('String speak()', 'Virtual call', 'Java looks up speak() in the runtime class’s table, not the variable’s type. Dog did not override speak, so Animal’s version runs, with this = the Dog.', {
      question: 'What will pet.speak() return?',
      options: ['"Dog says Woof"', '"animal says ..."', '"Dog says ..."', '"animal says Woof"'],
      answer: 0,
      why: 'Inside speak(), name() and sound() are virtual calls on this, which is a Dog, so both resolve to Dog’s overrides.',
    })
  t.call('name()', { this: ref('@1') }).panel('Dispatch', ['name() on this (a Dog)', 'Dog table → name() = Dog.name'])
    .step('@Override String name()', 'Calls inside speak dispatch again', 'speak() calls name() on this. this is a Dog, so Dog.name runs even though the code lives in Animal.')
  t.ret().set('name()', '"Dog"').call('sound()', { this: ref('@1') }).panel('Dispatch', ['sound() on this (a Dog)', 'Dog table → sound() = Dog.sound'])
    .step('@Override String sound()', 'Same for sound()', 'name() returned "Dog". Now sound() dispatches to Dog.sound as well.')
  t.ret().set('sound()', '"Woof"').set('returns', '"Dog says Woof"').unpanel('Dispatch')
    .step('String speak()', 'Build the result', 'speak() joins the results: "Dog says Woof".')
  t.ret().out('Dog says Woof').step('IO.println(pet.speak())', 'Print', 'This is polymorphism: the same call site behaves differently depending on the object’s runtime class.')
  return {
    id: 'dynamic-dispatch', title: 'Inheritance & dynamic dispatch', track: 'Objects & types', level: 'Intermediate', glyph: '↳',
    summary: 'How an Animal variable ends up running Dog’s methods.',
    code: t.code, steps: t.steps,
    simplifies: 'HotSpot keeps class metadata in Metaspace and calls the method table a vtable; the JIT often inlines or devirtualises these calls entirely. Temporary results are shown as pseudo-variables in the speak frame.',
    reference: { label: 'JLS 25 §15.12.4 Run-time evaluation of method invocation', url: JLS + 'jls-15.html#jls-15.12.4' },
  }
}

function records(): Lesson {
  const t = new Trace(`
    sealed interface Shape permits Circle, Square {}
    record Circle(double r) implements Shape {}
    record Square(double side) implements Shape {}

    double area(Shape s) {
        return switch (s) {
            case Circle c -> Math.PI * c.r() * c.r();
            case Square(double side) -> side * side;
        };
    }

    void main() {
        List<Shape> shapes = List.of(new Circle(1), new Square(2));
        for (Shape s : shapes) IO.println(area(s));
    }
  `)
  t.call('main()').panel('Sealed hierarchy', ['Shape permits only Circle and Square', 'the compiler knows every possible subtype'])
    .step('void main()', 'A sealed hierarchy', 'sealed limits who can implement Shape. Records are compact, immutable data classes.')
  t.alloc('@1', 'Circle', { r: 1.0 }, { note: 'record' }).alloc('@2', 'Square', { side: 2.0 }, { note: 'record' })
    .step('List<Shape> shapes', 'Create two records', 'Each record gets final fields, a constructor, accessors (r(), side()), equals, hashCode and toString for free. The int arguments widen to double.')
  t.alloc('@3', 'List (immutable)', [ref('@1'), ref('@2')]).set('shapes', ref('@3'))
    .step('List<Shape> shapes', 'An immutable list', 'List.of returns an unmodifiable list; calling add on it would throw UnsupportedOperationException.')
  t.set('s', ref('@1')).call('area()', { s: ref('@1') })
    .step('double area(Shape s)', 'First element: a Circle', 'The loop takes the first shape and calls area with it.')
  t.set('c', ref('@1')).panel('Pattern matching', ['s is a Circle? yes → bind c', 'no default branch needed: the switch is exhaustive over a sealed type'])
    .step('case Circle c', 'Type pattern', 'case Circle c tests the type and binds a typed variable in one go. No cast needed.')
  t.ret().out(String(Math.PI * 1 * 1)).unpanel('Pattern matching')
    .step('for (Shape s', 'π · 1 · 1', 'The switch expression yields π × 1 × 1 and the loop prints it.')
  t.set('s', ref('@2')).call('area()', { s: ref('@2') }).set('side', 2.0)
    .panel('Pattern matching', ['s is a Circle? no', 's is a Square? yes → record pattern', 'deconstruct: side = s.side() = 2.0'])
    .step('case Square(double side)', 'Record pattern', 'A record pattern checks the type and pulls the components out directly into variables.', {
      question: 'What does the loop print for the Square?',
      options: ['4.0', '4', '2.0', 'MatchException'],
      answer: 0,
      why: 'side is a double, so side * side is 4.0, and println(double) always shows the decimal point.',
    })
  t.ret().out('4.0').unpanel('Pattern matching').step('for (Shape s', 'Print', 'Add a new Shape subtype and every switch over Shape stops compiling until it handles the new case.')
  return {
    id: 'records-patterns', title: 'Records, sealed types & patterns', track: 'Objects & types', level: 'Intermediate', glyph: '◇',
    summary: 'Modern Java data modelling with exhaustive switch and record deconstruction.',
    code: t.code, steps: t.steps,
    simplifies: 'The List.of implementation class and the doubles stored in each record are simplified. Primitive types in patterns (JEP 507) are still a preview in Java 25 and are not used here.',
    reference: { label: 'JLS 25 §14.30 Patterns', url: JLS + 'jls-14.html#jls-14.30' },
  }
}

function exceptions(): Lesson {
  const t = new Trace(`
    void main() {
        try {
            IO.println(parse("42"));
            IO.println(parse("4x"));
        } catch (NumberFormatException e) {
            IO.println("bad: " + e.getMessage());
        } finally {
            IO.println("done");
        }
    }

    int parse(String text) {
        try {
            return Integer.parseInt(text) * 2;
        } finally {
            IO.println("parsed " + text);
        }
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'try / catch / finally decide where control goes when something throws.')
  t.call('parse()', { text: '"42"' }).set('returns', 84)
    .step('return Integer.parseInt(text) * 2', 'Compute the return value', 'parseInt("42") is 42, times 2 is 84. The return value is ready, but finally must run first.')
  t.out('parsed 42').step('IO.println("parsed " + text)', 'finally runs before returning', 'A finally block runs whether the try block returns normally or throws.')
  t.ret().out('84').step('IO.println(parse("42"))', 'Return 84', 'Only now does parse return, and main prints 84.')
  t.call('parse()', { text: '"4x"' }).call('Integer.parseInt()', { s: '"4x"' })
    .alloc('@1', 'NumberFormatException', { message: '"For input string: \\"4x\\""' }, { tone: 'hot', note: 'thrown' })
    .panel('In flight', ['NumberFormatException', 'For input string: "4x"'])
    .step('return Integer.parseInt(text) * 2', 'An exception is thrown', 'parseInt finds the x, creates an exception object and throws it. Normal execution stops.', {
      question: 'What is printed next?',
      options: ['parsed 4x', 'bad: For input string: "4x"', 'done', 'Nothing, the program crashes'],
      answer: 0,
      why: 'The exception leaves parseInt first, then hits parse’s finally block, which always runs before the exception keeps travelling.',
    })
  t.ret().out('parsed 4x').step('IO.println("parsed " + text)', 'Unwind, but run finally', 'parseInt’s frame is discarded. parse has no catch, but its finally block still runs.')
  t.ret().set('e', ref('@1')).tone('@1', undefined, 'caught').unpanel('In flight')
    .step('catch (NumberFormatException e)', 'Caught in main', 'parse’s frame is discarded too. main’s catch matches the type, and e now refers to the exception object.')
  t.out('bad: For input string: "4x"').step('IO.println("bad: "', 'Handle it', 'The handler reads the message from the exception.')
  t.unset('e').out('done').tone('@1', 'garbage', 'unreachable').step('IO.println("done")', 'main’s finally', 'main’s finally runs last. The exception object is no longer referenced.')
  return {
    id: 'exceptions', title: 'Exceptions & stack unwinding', track: 'Methods & errors', level: 'Intermediate', glyph: '!',
    summary: 'Watch frames pop as an exception travels, and when finally runs.',
    code: t.code, steps: t.steps,
    simplifies: 'The exception’s captured stack trace and parseInt’s internal helper frames are omitted. The pending return value is shown as a pseudo-variable.',
    reference: { label: 'JLS 25 §14.20 The try statement', url: JLS + 'jls-14.html#jls-14.20' },
  }
}

function recursion(): Lesson {
  const t = new Trace(`
    void main() {
        IO.println(fact(3));
    }

    int fact(int n) {
        if (n <= 1) return 1;
        return n * fact(n - 1);
    }
  `)
  t.call('main()').step('void main()', 'Enter main', 'Recursion is just a method calling itself. Each call gets its own frame and its own n.')
  t.call('fact(3)', { n: 3 }).step('int fact', 'fact(3)', 'A frame for fact with n = 3 is pushed on top of main.')
  t.call('fact(2)', { n: 2 }).step('return n * fact(n - 1)', 'fact(2)', 'n is not ≤ 1, so fact(3) must wait for fact(2). A second fact frame is pushed; the first one keeps its own n = 3.')
  t.call('fact(1)', { n: 1 }).step('return n * fact(n - 1)', 'fact(1)', 'And again for fact(1). Three fact frames are now on the stack.', {
    question: 'fact(1) reaches the base case. What does it return?',
    options: ['1', '0', '3', 'It calls fact(0)'],
    answer: 0,
    why: 'n <= 1 is true, so it returns 1 without recursing further. That base case is what stops the recursion.',
  })
  t.set('returns', 1).step('if (n <= 1) return 1', 'Base case', 'n ≤ 1, so fact(1) returns 1 without another call.')
  t.ret().set('returns', '2 × 1 = 2').step('return n * fact(n - 1)', 'Unwind: fact(2)', 'fact(1)’s frame is popped. fact(2) can finish: 2 × 1 = 2.')
  t.ret().set('returns', '3 × 2 = 6').step('return n * fact(n - 1)', 'Unwind: fact(3)', 'fact(3) finishes: 3 × 2 = 6.')
  t.ret().out('6').panel('Without a base case', ['every call pushes another frame', 'the thread stack is fixed (often 512 KB–1 MB, see -Xss)', '→ java.lang.StackOverflowError'])
    .step('IO.println(fact(3))', 'Print 6', 'The stack is back to just main. Forget the base case and the frames pile up until the JVM throws StackOverflowError.')
  return {
    id: 'recursion', title: 'Recursion & the call stack', track: 'Methods & errors', level: 'Beginner', glyph: '↺',
    summary: 'See frames stack up and unwind, and where StackOverflowError comes from.',
    code: t.code, steps: t.steps,
    simplifies: 'Return values are shown as pseudo-variables. Java does not do tail-call elimination, so the frame count is real.',
    reference: { label: 'JVMS 25 §2.5.2 Java Virtual Machine stacks', url: 'https://docs.oracle.com/javase/specs/jvms/se25/html/jvms-2.html#jvms-2.5.2' },
  }
}

export const objectLessons = [dispatch(), records()]
export const methodLessons = [recursion(), exceptions()]
