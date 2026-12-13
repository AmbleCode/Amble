# Places and map cards

`show_places` draws one to eight places in a Bot's conversation, with an optional
route between two of them. The Bot supplies every fact: name, address, coordinates,
its own note, and a rating, hours or price with the source it read. The app looks
nothing up and routes nothing.

## Map

A map appears only after the person presses **Show map**. Until then the card makes
no network request. The map runs in Amble's existing sandboxed HTML frame with the
same rules as a published page: no app access, no cookies or storage, no scripts or
styles from anywhere but the page itself.

Tiles come from [OpenTopoMap](https://opentopomap.org), which serves raster tiles
with no key or account. Its FAQ permits use in an application while the servers are
not overloaded, and asks for the credit shown under the map: map data ©
OpenStreetMap contributors, SRTM; map style © OpenTopoMap (CC BY-SA). The public
servers have no uptime guarantee, so the page says so and keeps the place list
readable when tiles fail.

**What leaves the device:** only after **Show map**, the tile addresses for the area
around the places — which carry the coordinates and zoom — go to
`a`/`b`/`c.tile.opentopomap.org`, together with the usual request metadata such as
the IP address. There is no key, no account, no cookie and no identifier from
Amble. The Bot is not told what the person pans to. The frame's policy allows images
from those three hosts and nothing else.

## Directions

The card never computes a route or a travel time. **Directions** opens OpenStreetMap's
own directions page with the two places, in the person's browser or maps app; the
mode chooses its engine. A route without a stated start has no directions button,
because the app is not told where the person is.

## Bounds

Up to eight places, each name 120 characters, latitude and longitude given together
or not at all, and a route that names two different places in the list. Bot output is
untrusted: the app checks the result against the same schema before drawing it.
