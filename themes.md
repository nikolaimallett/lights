# lights — Themes

> A theme is a full landscape (UI.md): terrain, lighting, placement, motion —
> not a palette swap. Scenes register in `src/view/themes/` and the view
> resolves one from `?theme=`. This file records what each scene is and what
> we want from it next.
>
> Roadmap entries are wishes, not a schedule. When one matures it graduates
> into a milestone in [`flows.md`](flows.md); when it doesn't, it gets cut.

---

## The valley

The default scene: a night valley seen from a ridge. Brightness and pulse
carry status, hue carries trend, placement carries the district.

### Roadmap

No open ideas yet.

## The aquarium

A dim tank seen from the front; fish carry the estate. Species read the
monitor type (`probe`), coloration is the individual's and means nothing,
swim speed is the trend channel, posture is the status channel.

### Roadmap

- **Schooling.** Related fish swim together in a loose school instead of each
  holding its own territory. "Related" today means same species (probe); if
  the world model grows tags (v2, from Uptime Kuma monitor tags), it could
  mean tagged groups. Open: how schooling squares with placement-by-district
  — proposal: a school centroid per district × species that drifts slowly
  inside the district, so both channels still read; dead fish still leave
  the school and settle on the gravel.

- **Bubbles.** The one element that maps to no data; cut when the aquarium
  landed. Candidate for shimmer-class texture if the water reads dead — same
  category as caustics and swaying kelp: part of how the scene is drawn,
  carrying no state.

- **Depth preferences.** Species shape their vertical distribution within the
  district — guppies mid-water, angelfish higher in the column — so a district
  reads by species as well as by placement. Open: does vertical segregation
  keep placement-by-source legible, or muddy it?

- **Shelter.** A maintenance fish rests in or beside kelp and rocks rather
  than hovering mid-water: intentional downtime reads as sheltering. The
  breath pulse stays; only the posture's address changes.