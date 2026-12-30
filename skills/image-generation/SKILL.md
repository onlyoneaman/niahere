---
name: image-generation
description: Generate images using OpenAI (default) or Gemini. Use when asked to generate, create, or make images. Supports text-to-image and image editing with reference images.
---

# Image Generation

General-purpose image generation skill supporting **OpenAI** (default) and **Gemini**.

## Script

`scripts/generate_image.py` — zero external dependencies (stdlib only).

## Setup

API keys in `~/.niahere/config.yaml`:

```yaml
openai_api_key: sk-...
gemini_api_key: AIza...
```

Or set via CLI or environment variables:

```bash
nia config set openai_api_key sk-...
nia config set gemini_api_key AIza...
```

Keys are resolved in order: `--api-key` flag > env var (`$OPENAI_API_KEY` / `$GEMINI_API_KEY`) > `config.yaml`.

## Providers & Models

| Provider             | Default Model                          | Alternatives                                                         |
| -------------------- | -------------------------------------- | -------------------------------------------------------------------- |
| **OpenAI** (default) | `gpt-image-2.6-sunburst`               | `gpt-image-2.6-flare` (faster)                                       |
| **Gemini**           | `gemini-nano-banana-3` (Nano Banana 3) | `gemini-3-pro-image` (Pro), `gemini-3.1-flash-lite-image` (cheapest) |

`gpt-image-2` shuts down on 10 Feb 2027. The `gpt-image-1` family and the Gemini `-image-preview` models are past their published shutdown dates, so do not rely on them.

## Per-image pricing (December 2026)

Output only, from the OpenAI and Google pricing pages.

| Model                              | Price                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------- |
| `gpt-image-2.6-sunburst`, `-flare` | 1024x1024: $0.025 low, $0.043 medium, $0.053 high, $0.094 xhigh, $0.211 max |
| `gemini-nano-banana-3`             | $0.034 (1K), $0.050 (2K), $0.113 (4K)                                       |
| `gemini-3-pro-image`               | $0.134 (1K/2K), $0.24 (4K)                                                  |

## Quick Reference

```bash
SCRIPT="$(dirname "$0")/scripts/generate_image.py"   # or the absolute path under your skills dir

# Basic generation (OpenAI, default)
python3 $SCRIPT --prompt "A sunset over mountains"

# High quality
python3 $SCRIPT --prompt "Oil painting of a forest" --quality high

# 2K output (either provider)
python3 $SCRIPT --prompt "Detailed cityscape" --resolution 2K

# Aspect ratio
python3 $SCRIPT --prompt "Portrait photo" --aspect-ratio 3:4

# With reference image (OpenAI edit mode)
python3 $SCRIPT --prompt "Add a rainbow to this scene" --reference photo.png

# Gemini provider
python3 $SCRIPT --provider gemini --prompt "Watercolor sunset" --aspect-ratio 16:9

# Gemini 4K
python3 $SCRIPT --provider gemini \
  --prompt "Cinematic landscape" --resolution 4K --aspect-ratio 16:9

# Gemini with reference
python3 $SCRIPT --provider gemini --reference face.png \
  --prompt "Same person sitting in a cafe, natural lighting" --aspect-ratio 9:16

# Custom output location
python3 $SCRIPT --prompt "A cat" --output /path/to/output/
```

## Aspect Ratios

| Use Case        | Ratio           | Notes         |
| --------------- | --------------- | ------------- |
| Square / social | `1:1`           | Default       |
| Portrait        | `3:4` or `2:3`  | Vertical      |
| Landscape       | `4:3` or `16:9` | Wide          |
| Phone / story   | `9:16`          | Vertical tall |
| Ultrawide       | `21:9`          | Cinematic     |

OpenAI maps ratios to closest supported size. At `--resolution 1K` (default): `1024x1024`, `1024x1536`, `1536x1024`. At `--resolution 2K`: `2048x2048`, `1536x2048`, `2048x1536` (dims must be multiples of 16).

## Resolution (`--resolution`)

- OpenAI: `1K` (default) or `2K`.
- Gemini: `1K` (default), `2K`, or `4K`.

## OpenAI Quality (`--quality`)

Applies to all `gpt-image-*` models.

- `auto` (default) — let the model decide
- `max`, `xhigh` — most detail, slowest and priciest
- `high` — high quality, slower
- `medium` — balanced
- `low` — fastest, cheapest

## Structured Prompt Tips

For photorealistic results, use structured JSON prompts covering separate concerns:

```json
{
  "subject": "description of the main subject, pose, expression",
  "clothing": "specific garments, colors, fabrics",
  "camera": "lens mm, aperture, shot type, angle",
  "lighting": "source, direction, quality, shadows",
  "environment": "setting, background elements, atmosphere",
  "color_grading": "palette, contrast, mood",
  "technical": "style keywords — photorealistic, 8k, hyper-detailed"
}
```

Key principles:

1. **Separate concerns** — one aspect per block
2. **Specify camera** — lens mm and aperture drive realism
3. **Light direction** — "soft light from upper right" > "good lighting"
4. **Material callouts** — "ribbed knit", "satin", "denim" > "nice clothes"
5. **Avoid over-constraining** — 2-3 adjectives per block max

## Provider Selection Guide

| Need                                 | Use                                                     |
| ------------------------------------ | ------------------------------------------------------- |
| General image gen, highest quality   | OpenAI `gpt-image-2.6-sunburst`                         |
| Budget-friendly                      | `--quality low` or Gemini `gemini-3.1-flash-lite-image` |
| Reference-based identity (same face) | Gemini (better at preserving identity from reference)   |
| Image editing / inpainting           | OpenAI edit mode (`--reference`)                        |
| 4K output                            | Gemini (`--resolution 4K`)                              |
| Free tier / no OpenAI key            | Gemini                                                  |

## Combining with Bella

For Bella-specific image generation (identity-locked, reference-based), use the bella skill's `bella-image-generation.md` workflow instead. This skill is for general-purpose image generation without persona constraints.
