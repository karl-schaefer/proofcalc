# Tableau rules

## Lines
A tableau line is a signed labelled formula `w: T A` or `w: F A`, displayed as
`w: A` and `w: ¬A`, or an access line `wRv`. `w: T A` stands for `ST(A, w)`; the
modal rules are the rules for its translation.

Start: `w0: T P` for every premise, `w0: F C` for the conclusion. In global mode
every world that is created also receives `w: T P` for every premise.

## Propositional rules
| Line | Result |
| --- | --- |
| T ¬A | F A |
| F ¬A | T A |
| T A∧B | T A, T B |
| F A∧B | F A \| F B |
| T A∨B | T A \| T B |
| F A∨B | F A, F B |
| T A→B | F A \| T B |
| F A→B | T A, F B |
| T A↔B | T A, T B \| F A, F B |
| F A↔B | T A, F B \| F A, T B |

(`|` splits the branch; labels are unchanged.)

## Modal rules
| Line | Result |
| --- | --- |
| w: T □A, wRv | v: T A |
| w: F ◇A, wRv | v: F A |
| w: F □A | new v: wRv, v: F A |
| w: T ◇A | new v: wRv, v: T A |

With transitivity, additionally `w: T □A, wRv ⇒ v: T □A` (and likewise for
`F ◇A`).

## Frame rules
- reflexive: add `wRw` for every world.
- symmetric: `wRv ⇒ vRw`.
- transitive: `uRv, vRw ⇒ uRw`.
- euclidean: `wRv, wRu ⇒ vRu`.
- serial: a world that carries `T □A` or `F ◇A` and has no successor gets a new
  successor. Serial worlds without such lines need none; the countermodel gives
  them a loop.

The relation on a branch is the closure of the created edges under the frame
rules.

## Quantifier rules
Terms are ground; the domain is shared by all worlds.

| Line | Result |
| --- | --- |
| w: T ∀x A | w: T A[t/x] for every ground term t of the branch |
| w: F ∃x A | w: F A[t/x] for every ground term t of the branch |
| w: F ∀x A | w: F A[c/x], c new |
| w: T ∃x A | w: T A[c/x], c new |

If the branch has no ground term, the first two rules introduce one constant.
The last two need no new constant if some term already yields the line.

## Identity and closure
Identity lines generate a congruence on ground terms (reflexive, symmetric,
transitive, closed under function symbols), shared by all worlds. A branch closes
on:
- `w: T ⊥` or `w: F ⊤`;
- `w: T A` and `w: F A`;
- `w: T P(s…)` and `v: F P(t…)` with `w = v` and `sᵢ ≈ tᵢ`;
- `F s = t` at any world with `s ≈ t`.

Instantiation with one term of each congruence class suffices.

## Restrictions that ensure termination
- A witness rule (`F □A`, `T ◇A`, `F ∀`, `T ∃`) is not applied if the line it
  would produce already holds (for worlds: at some successor that is not inside
  a blocked subtree).
- Blocking is used if the relation is transitive or premises are global, unless
  the frame is euclidean (or symmetric and transitive). A world is blocked if an
  older unblocked world carries all its lines (with symmetry: exactly its
  lines). Blocked worlds get no new successors. In the countermodel, edges into a
  blocked world lead to its blocker and its descendants are dropped.
- Euclidean frames need no blocking: all non-root worlds form one cluster, so
  the witness restriction bounds the number of worlds.

## Fairness
Non-branching propositional and ν rules first, then branching rules. Witness
rules and universal instantiations are applied in rounds: every round serves all
witness lines present at its start and then instantiates every universal line
with every term present at its start. Limits on lines, worlds, terms and time
end the search with **unknown**.

## Finite-witness pass
The rules above can create new constants for ever although a finite countermodel
exists (`□∃x Fx ⊭ ∃x □Fx`). If the search ends unknown and the argument has
quantifiers, it is repeated with witness rules that branch over the existing
ground terms and, below a bound n on the number of constants, a new one, for
n = 1, 2, 3, 4. This pass only looks for countermodels: a closed tableau in it
proves nothing.

## Countermodels
An open, saturated branch yields a model: worlds are the unblocked reachable
worlds, the domain is the set of congruence classes (one element if there are no
terms), an atom is true at w iff the branch has `w: T` of it, function values not
fixed by the branch are arbitrary, `w0` is the designated world. The model is
reported only if the independent checker confirms the frame conditions, the
premises and the failure of the conclusion.
