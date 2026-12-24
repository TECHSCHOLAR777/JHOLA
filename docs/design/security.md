# Security

## Who we trust

```mermaid
flowchart LR
  U[User text] -->|secret check, size limit| S[Server rules]
  S -->|words only| M[Model, optional]
  M -->|asks for tools| S
  S -->|counted, resolved, allowed| T[TinyFish agents]
  T -->|checked result| S
  S -->|escaped| B[Browser]
  F[Family PIN] --> S
```

Trusted: server code and the family PIN. Not trusted: browser requests, model output, shop pages, shared links.

| Threat | Defence |
| --- | --- |
| A route that spends without the checks | Money leaves only through `lib/tinyfish.js`, which calls `spend()`. A test walks the router and fails on any POST route nobody has classified |
| Order, Compare and Forms skip the basket rules | Off unless `JHOLA_LABS=1`. When on, they are counted and Order obeys the avoid list |
| Client claims an item is resolved, or a swap is accepted | The server resolves and judges again; an unaccepted swap is refused |
| Secret typed into any box | `hasSecret` in parse, start, chat, order, compare, forms and settings, before storing, logging or sending |
| Speech | The browser maker may process the sound before we see it. The screen says so; we do not claim otherwise |
| Shop page or product name gives orders to an agent | Names are cut to 120 characters, stripped of quotes and line breaks, and marked as data. Agents have no pay tool. Results follow a schema and are checked |
| Agent orders or pays anyway | Order check after every run, stop all carts, alarm |
| Fill empties the user's own cart | Said on the plan before approval, and again after |
| Visitor spends the owner's money | Own key per visitor; the owner's model key is never used for them |
| Limits changed by the wrong person | Family PIN; wrong tries are limited |

## Risks we accept or watch

| Risk | Chance | Harm | Answer |
| --- | --- | --- | --- |
| Too many questions, user gives up | High | High | Usuals first, joined questions, remembered answers, count questions per list in evals |
| Wrong correction | Medium | High | Never silent; typo set must show 0 |
| Shop layout changes | High | High | Browser scan, honest message |
| Catalogue has gaps | High | Medium | Unknown words still work after one yes |
| Wrong word in a new language | Medium | High | One language at a time, native reader before release |
