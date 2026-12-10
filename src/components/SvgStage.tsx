import { memo, useId, useMemo } from 'react';
import type { MedicalScene, StudioConfig } from '../types/medicalSvg';
import { compileStandaloneSvg } from '../utils/svgEngine';
import { Illustration } from '../engine/Illustration';

interface SvgStageProps {
  scene: MedicalScene;
  config: StudioConfig;
  className?: string;
  staticPreview?: boolean;
  viewBoxOverride?: string;
  showRigOverride?: boolean;
  runKey?: number;
  testId?: string;
}

export const SvgStage = memo(function SvgStage({
  scene,
  config,
  className = '',
  staticPreview = false,
  viewBoxOverride,
  showRigOverride,
  runKey = 0,
  testId,
}: SvgStageProps) {
  const reactId = useId();
  const scopeId = useMemo(
    () => reactId.replace(/[^a-zA-Z0-9]/g, ''),
    [reactId],
  );

  const effectiveMode = staticPreview
    ? 'frozen'
    : config.playMode === 'frozen'
      ? 'frozen'
      : config.isPlaying && config.playMode !== 'pause'
        ? 'play'
        : 'pause';

  const compiledSvg = useMemo(
    () =>
      scene.rigged
        ? ''
        : compileStandaloneSvg(scene, config, {
            staticExport: staticPreview,
            scopeId,
            viewBoxOverride,
          }),
    [scene, config, staticPreview, scopeId, viewBoxOverride],
  );

  if (scene.rigged) {
    return (
      <div
        data-testid={testId}
        data-scene-id={scene.id}
        data-style={config.style}
        data-playing={String(effectiveMode === 'play')}
        data-rigged="true"
        className={`mv-svg-stage select-none ${className}`}
      >
        <Illustration
          key={runKey}
          scene={scene.rigged.scene}
          rig={scene.rigged.rig}
          fever={config.intensity}
          speed={config.speed}
          accentColor={config.primaryColor}
          vectorStyle={config.style}
          backgroundMode={config.backgroundMode}
          mode={effectiveMode}
          extras={config.showParticles}
          showRig={showRigOverride ?? config.showRig}
          viewBox={viewBoxOverride}
          className="max-w-full max-h-full w-full h-full block"
        />
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      data-scene-id={scene.id}
      data-style={config.style}
      data-playing={String(config.isPlaying && !staticPreview)}
      className={`mv-svg-stage select-none ${className}`}
      dangerouslySetInnerHTML={{ __html: compiledSvg }}
    />
  );
});
