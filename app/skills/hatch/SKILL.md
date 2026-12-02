---
name: hatch
description: Hatch a new animated Bot pet from a description or reference image. Use when the user types /hatch, or asks to create, generate, draw or design a pet, mascot or sprite sheet for their Bots. You draw the animation rows with your own image generation tool, pack them into a valid pet sheet with the bundled script, and add the pet to the owner's pet library with add_pet.
---

> Portions Copyright (c) 2025 Nous Research (MIT; see `legal/third-party-notices.txt`). Modified by
> Amble.

# Hatch a pet

Make one new Bot pet: a small animated mascot, drawn as a sprite sheet, packed into the petdex layout and added to the owner's pet library so it shows under **Your pets** in the Bots pet picker on every paired device.

The person's request is the pet's description (for example `/hatch a cyber fox with a scarf`). If they gave no description and attached no reference image, ask what the pet should look like before you draw anything.

## 1. Draw the sheet with your own image generation tool

Use **your own image generation tool** to draw the sheet. Do not call another image service, do not ask for an API key, and do not add a provider. If you cannot generate images in this session, say so plainly and stop.

If the person attached a reference image, use it as the reference for every row so the character stays the same.

Draw 9 rows of 8 poses, one row per animation, in this order (poses in time order; the last two poses of a row may repeat or vary slightly):

1. idle
2. running-right
3. running-left
4. waving
5. jumping
6. failed
7. waiting
8. running
9. review

Rules for the picture:

- The same character in every pose: same size, style, colours and proportions, feet near the bottom of each pose, space around the pet.
- One flat background colour the pet does not use, filling the whole image. No text, labels, borders or grid lines.
- Equal rows and columns as far as you can manage. The packer finds the gaps, so exact spacing is not needed.
- Drawing each row as its own strip, then joining the strips into one image, often gives better rows than one large picture. Row by row is fine.

Save the combined sheet as a PNG inside the current workspace, for example `pet-work/sheet.png`.

## 2. Pack and validate it

The `scripts` folder next to this file holds the atlas assembly. It cuts each pose, removes the background, gives every pose one shared scale and registers each row, then writes the 1536 x 1872 sheet (8 columns by 9 rows of 192 x 208) and validates it.

It needs Python 3 with Pillow. Check with `python -c "import PIL"`; if it is missing, install it for the current user with `python -m pip install --user pillow`.

```
python -I <this skill's folder>/scripts/rebuild_pet_sheet.py pet-work/sheet.png pet-work/pet.png 8 9
```

The last two numbers are the poses per row and the number of rows. The script prints a report and exits non-zero if the sheet is not valid. If it fails, read the report, fix the picture (usually uneven poses, a background that matches the pet, or poses that touch) and draw the affected rows again. Look at `pet-work/pet.png` before you add it: the pet should be the same size in every cell and stay on the same ground line.

## 3. Add it to the pet library

Call the `add_pet` tool with the packed file:

- `path`: the packed PNG, for example `pet-work/pet.png`. It must be inside the current workspace or the Downloads folder, and 4 MiB or smaller.
- `name`: a short display name, up to 40 characters.

`add_pet` is for the owner's agents; a Bot cannot use it. It does not give the pet to a Bot. If the person named a Bot for this pet and `set_bot_pet` is available, call it with that Bot's `agentId` and the pet's `id`. Otherwise tell the person where to choose it: **Bots**, open the pet picker, then **Your pets**.

If `add_pet` is not available in this session, give the person the full path of the packed PNG and tell them to use **Import your own pet** in the pet picker.

## Notes

- You are responsible for the licence of any reference image. Say so if the person supplies art that is not theirs.
- Do not overwrite an existing pet unless the person asks: omit `id` so a new pet is created.
- Keep the working files in the workspace until the person confirms the pet looks right.
