# Security and risk

Trust boundaries and what can go wrong.

## Risks

| Risk | Likelihood | Effect | Answer |
| --- | --- | --- | --- |
| Too many questions, user gives up | High | High | Limit of 3, usuals first, one-tap answers, visible defaults |
| Catalogue wrong or thin for a region | High | Medium | Unknown needs still work after one confirmation; data file easy to extend |
| Typo fix turns a real product into another | Medium | High | Only suggest; never on short words or known brands |
| Translated words are wrong | Medium | High | Echo every item back before spending; native speaker review before claiming a language |
| Substitute harms someone (allergy, diet, medicine) | Low | Severe | Hard lines in code, avoid list, explicit yes |
| A new route skips the gate | Medium | High | One `startBasket`; a test lists every route that can start a run |
| Secret detector misses or over-blocks | Medium | High | Shared tests; ask again politely; no model decides this |
| Shop page text tries to instruct the agent | Medium | High | Page text is data; schema output; no pay tool; server checks results |
| Shop layout changes | High | High | Browser scan fallback, honest "could not check" |

## Security boundaries

```mermaid
flowchart LR
  U[User text, voice] -->|secret guard, size limit| S[Server rules]
  S -->|redacted, no profile data| M[LLM, optional]
  M -->|tool requests only| S
  S -->|one gate: resolved, limits, budget| T[TinyFish agents]
  T -->|schema, block and order checks| S
  S -->|escaped text| B[Browser]
  F[Family PIN] --> S
```

The model never holds keys, profile data or a way to spend. Shop pages, model output and browser requests are all untrusted.
