# Features

`Γ ⊨ C` is decided in the chosen logic and consequence mode by searching for a
model of `Γ ∪ {¬C}`. "Satisfiable" means: some model (local: some world) makes
all of Γ true (global: true at all worlds). Every query can answer unknown, and
results depending on an unknown query are marked as such.

1. **Validity**: `Γ ⊨ C`.
2. **Joint satisfiability**: is Γ satisfiable? Checked first; an unsatisfiable Γ
   is reported as a warning (the argument is then trivially valid).
3. **Minimal premise sets**: all ⊆-minimal Δ ⊆ Γ with `Δ ⊨ C`. A set is called
   minimal only if each set obtained by dropping one member has a countermodel.
4. **Minimal logic** (modal arguments): the weakest named logics in which the
   argument is valid. There may be several incomparable ones.
5. **Dropped premise**: for each P in Γ, a countermodel to `Γ∖{P} ⊨ C`, if any.
6. **Independence**: for each P in Γ, does `Γ∖{P} ⊨ P`?
7. **Conclusion alone**: is `⊨ C` (valid by itself) or `⊨ ¬C` (contradictory)?
8. **Comparison** of arguments A and B: both verdicts; whether A's conclusion
   entails B's and conversely; whether A's premises entail every premise of B and
   conversely.
9. **Tableau**: the tableau for feature 1, on demand, replayable step by step.

Queries are cached by (set of premises, conclusion, logic, mode). The prover runs
in a Web Worker with a time limit per query.
