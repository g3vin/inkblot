/**
 * landingFootage.js — the clips the landing page can show behind its piles, picked with
 * the arrows in its footer (ProjectLanding) and played by LandingBackdrop. Each is
 * encoded small and frosted, as LandingBackdrop's header describes.
 */
const clip = (name) => ({
  mp4: `/media/landing/${name}-frost.mp4`,
  webm: `/media/landing/${name}-frost.webm`,
  poster: `/media/landing/${name}-frost-poster.jpg`,
})

export const LANDING_FOOTAGE = [
  'leaves',
  'clip-10541009',
  'clip-12275848',
  'clip-16922430',
  'clip-12496902',
  'clip-7401029',
].map(clip)
