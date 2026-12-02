import { Composition } from 'remotion'
import { FPS, FRAMES, MoneyFilm } from './MoneyFilm'

// The same film in two shapes: wide for computers, tall for phones.
export const Root = () => (
  <>
    <Composition id="wide" component={MoneyFilm} durationInFrames={FRAMES} fps={FPS} width={1920} height={1080} />
    <Composition id="tall" component={MoneyFilm} durationInFrames={FRAMES} fps={FPS} width={1080} height={1350} />
  </>
)
