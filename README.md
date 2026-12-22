<p align="center">
    <img src="./maintenance/orbit.svg" width="280" alt="An orange moon with a mountain skyline and an orbiting waypoint" />
</p>

<h1 align="center">MoonLand</h1>
<p align="center"><strong>Turn panoramic photos into places you can explore.</strong></p>

## Where it started

I started MoonLand in April 2018 to let people build virtual tours without writing code.
A creator could upload a 360° photo, place a hotspot in the scene and choose where it led.
The original editor used React and Redux, with a React VR viewer and Firebase behind it.

## The rebuild

The first design challenge is the step between two photos. Click a doorway and the next
room should come into view as you move through it. The editor should make placing that
doorway as easy as pointing at it.

Existing tours matter, too. The rebuild needs to preserve the version a visitor saw,
even when the creator had a newer draft in progress.

## Current status

The editor and viewer are offline. This repository currently contains the static
[maintenance page](https://moonland-prod.web.app/) and the Firebase rules that deny
client access during the rebuild.

To preview the page locally, run the following from the repository root and open
[localhost:8080](http://localhost:8080).

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory maintenance
```
