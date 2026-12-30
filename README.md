# lights

An uptime/system status/monitoring platform meant to look like a good view. Blinkenlichten-as-landscape.

Originally meant to replicate the experience of looking across a valley out west and seeing flickering city lights in the distance, or watching traffic on roads on the other side of river valleys in the Appies.

## Run it

`npm ci`, then run lights against the estate in a gitignored `lights.toml`
(`lights.example.toml` is the documented shape):

```sh
npm run dev
```

A source that needs credentials names them, and the server resolves the name
from the environment at startup — e.g. `credentials = "kuma"` reads
`LIGHTS_KUMA_TOKEN`. A Beszel hub with open API rules needs no credential at
all: leave `credentials` off the source and lights reads it anonymously.

The view lands at http://localhost:3000. A theme is a full landscape, chosen
with `?theme=`:

| Theme | Slug | Scene |
| --- | --- | --- |
| The aquarium | `tank` | The default: a dim tank seen from the front, fish carrying the estate. |
| The valley | `valley` | A night valley seen from a ridge, lights in the distance. |
| The skyline | `skyline` | A night city across the water, its roads carrying observed traffic. |

```sh
open "http://localhost:3000/?theme=valley"
```

The server holds source credentials. Unconfigured, it is LAN-only with no
auth — do not expose it beyond the LAN. lights can be shared beyond it, though:
an opt-in SSO gate (design.md §Auth) turns on with `LIGHTS_OIDC_ISSUER`.
