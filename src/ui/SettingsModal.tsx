import { LANGUAGES, LANGUAGE_NAMES, setLanguage, useT, type Language } from '../i18n';
// Settings, in five tabs. Loaded on demand (see Modals.tsx).

import { useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, useUI, type Settings } from '../game/store';
import { bindHint } from '../game/bindings';
import { RESOURCES, type Resource } from '../engine/types';
import { CARD_NAMES } from '../game/names';
import { session } from '../app/session';
import { LineIcon, type LineIconName } from './LineIcons';
import { Morph } from './Morph';
import { PlayerInterfaceSelector } from './PlayerInterfaceSelector';
import { ControlsSettings } from './ControlsSettings';
import { Modal, TabPanel, Tabs, closeBack } from './ModalFrame';
import { applyVolume, setMuted } from '../audio/mute';
import { sfx } from '../audio/sfx';
import { applyDisplaySettings, effectiveScale, reducedMotion } from '../app/display';
import { deviceQuality, rememberedQuality } from '../app/deviceQuality';
import type { Quality } from '../render/core/stage';
import { isProjectorProfile, PROJECTOR_SCALES } from '../app/presentationStorage';

type SettingsTab = 'look' | 'play' | 'controls' | 'sound' | 'access';

/** The settings tab last open (kept while the page is). */
let lastSettingsTab: SettingsTab = 'look';
let lastProjectorTab: SettingsTab = 'access';

const SKY_FIXED: [Settings['timeOfDay'], string, LineIconName][] = [
  ['morning', 'Morning', 'sunrise'],
  ['noon', 'Noon', 'noon'],
  ['golden', 'Golden hour', 'sunset'],
  ['dusk', 'Dusk', 'dusk'],
  ['night', 'Night', 'moon'],
];

const WEATHER_OPTIONS: [Settings['weather'], string, LineIconName][] = [
  ['clear', 'Clear', 'sun'],
  ['changing', 'Changing', 'changing'],
  ['cloudy', 'Cloudy', 'cloud'],
  ['rain', 'Rain', 'rain'],
  ['storm', 'Storm', 'storm'],
];

/** Depth of field: three steps rather than a slider (older saves sit on the nearest). */
const BLUR_STEPS: [number, string][] = [
  [0, 'Off'],
  [0.5, 'Soft'],
  [1, 'Strong'],
];

const WEATHER_NOTE: Record<Settings['weather'], string> = {
  changing: 'Mostly clear, with a passing shower and sometimes a rainbow.',
  clear: 'Fair weather all game.',
  cloudy: 'A soft grey sky that never rains.',
  rain: 'Steady rain, with puddles and a rough sea.',
  storm: 'Heavy rain, strong wind and lightning.',
};

const QUALITY_NAME: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

const QUALITY_NOTE: Record<Quality, string> = {
  low: 'Fastest: lighter foliage and shadows, no ambient occlusion.',
  medium: 'Balanced. Ambient occlusion and anti-aliasing.',
  high: 'Lamps, sea reflections and depth of field. Slower first load.',
  ultra: 'Everything on, at a higher resolution.',
};

export function SettingsModal() {
  const tr = useT();
  const settings = useUI((s) => s.settings);
  const active = useUI((s) => s.quality);
  const inGame = useUI((s) => s.screen === 'game');
  const projector = useUI((s) => !!s.online?.projector);
  const muted = useUI((s) => s.muted);
  const set = useUI((s) => s.set);
  const [tab, setTab] = useState<SettingsTab>(projector ? lastProjectorTab : lastSettingsTab);
  const [resetting, setResetting] = useState(false);
  const showTab = (t: SettingsTab) => {
    if (projector) lastProjectorTab = t;
    else lastSettingsTab = t;
    setTab(t);
  };
  const previewAt = useRef(0);
  // Only what actually changes is applied: choosing the quality already drawn (or Reset when
  // nothing differs) would otherwise pause play and rebuild every shader for nothing.
  const upd = (p: Partial<Settings>) => {
    const next = { ...settings, ...p };
    const changed = (k: keyof Settings) => p[k] !== undefined && p[k] !== settings[k];
    set({ settings: next });
    if (changed('quality')) {
      if (p.quality === 'auto')
        void (async () => {
          const q = rememberedQuality() ?? (await deviceQuality());
          // Only apply if the user has not switched away from Auto while deviceQuality() resolved.
          if (isProjectorProfile() === projector && useUI.getState().settings.quality === 'auto') void session.applyQuality(q, settings.quality);
        })();
      else if (p.quality) void session.applyQuality(p.quality, settings.quality);
    }
    if (changed('sound') || changed('music')) {
      applyVolume();
      // Give a gentle click preview while dragging the Effects slider so players can gauge loudness live.
      if (changed('sound') && !muted && next.sound > 0) {
        const now = performance.now();
        if (now - previewAt.current > 140) {
          previewAt.current = now;
          sfx.unlock();
          sfx.play('click');
        }
      }
    }
    // (A change made here comes on in a few seconds, not at the game's own slow pace.)
    if (changed('timeOfDay')) session.world?.setTimeMode(next.timeOfDay, true);
    if (changed('blur')) session.world?.stage.setBlur(next.blur);
    if (changed('weather') && session.world) session.world.weather.setMode(next.weather, session.world.time.night.value, true);
    if (changed('uiScale') || changed('reduceMotion')) applyDisplaySettings(next);
    // (Reduced motion keeps the camera's motion blur off whatever its own switch says.)
    if (changed('motionBlur') || changed('reduceMotion')) session.world?.stage.setMotionBlur(next.motionBlur && !reducedMotion());
  };
  // A labelled choice: its icon and name, the options, and a note under them.
  const field = (icon: LineIconName, label: string, control: ReactNode, note?: ReactNode) => (
    <div className="field" role="group" aria-label={label}>
      <span className="field-label">
        <span className="field-name">
          <LineIcon name={icon} size={18} />
          {label}
        </span>
      </span>
      {control}
      {note && <p className="setting-note">{note}</p>}
    </div>
  );
  const seg = <T extends string | number>(opts: [T, string][], v: T, on: (x: T) => void, disabled = false) => (
    <div className={`seg${disabled ? ' disabled' : ''}`}>
      {opts.map(([k, l]) => (
        <button key={String(k)} type="button" className={v === k ? 'on' : ''} aria-pressed={v === k} disabled={disabled} onClick={() => (v !== k && sfx.play('click', { volume: 0.62 }), on(k))}>
          {tr.copy(l)}
        </button>
      ))}
    </div>
  );
  // Choices shown as pictures: an icon over each name.
  const tiles = <T extends string>(opts: [T, string, LineIconName][], v: T | null, on: (x: T) => void) => (
    <div className="tiles" style={{ ['--n' as string]: opts.length }}>
      {opts.map(([k, l, icon]) => (
        <button key={k} type="button" className={`tile${v === k ? ' on' : ''}`} aria-pressed={v === k} onClick={() => (v !== k && sfx.play('click', { volume: 0.65 }), on(k))}>
          <LineIcon name={icon} size={24} />
          <span>{tr.copy(l)}</span>
        </button>
      ))}
    </div>
  );
  const slider = (icon: LineIconName, label: string, value: number, on: (v: number) => void, disabled = false) => (
    <label className="slider-row">
      <LineIcon name={icon} size={20} />
      <span className="slider-label">{label}</span>
      {/* (--v: how far along, for the track's fill where the slider is drawn by ui.css, on a touch screen.) */}
      <input type="range" aria-label={tr.format('volume', { label })} min={0} max={1} step={0.05} value={value} disabled={disabled} style={{ ['--v' as string]: value }} onChange={(e) => on(Number(e.target.value))} />
      <span className="field-value">
        <Morph>{disabled ? tr("Off") : `${Math.round(value * 100)}%`}</Morph>
      </span>
    </label>
  );
  const toggle = (icon: LineIconName, label: string, hint: string, checked: boolean, on: (v: boolean) => void, disabled = false) => (
    <label className={`toggle-row${disabled ? ' disabled' : ''}`}>
      <LineIcon name={icon} size={20} />
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        <span className="toggle-hint">{hint}</span>
      </span>
      <input type="checkbox" role="switch" className="switch" checked={checked} disabled={disabled} onChange={(e) => (sfx.play('click', { volume: 0.62, rate: e.target.checked ? 1.06 : 0.94 }), on(e.target.checked))} />
    </label>
  );
  // The sun: moving (by day only, or through day and night), or held at a set time.
  const fixedSky = SKY_FIXED.some(([k]) => k === settings.timeOfDay);
  const skyMode = fixedSky ? 'fixed' : settings.timeOfDay;
  const effectsOn = active === 'high' || active === 'ultra';
  // (Below High neither effect is drawn, and reduced motion keeps the motion blur off: the controls
  // then show what is drawn, off, and say why, while the choice for High and Ultra is kept.)
  const blurStep = effectsOn ? BLUR_STEPS.reduce((a, b) => (Math.abs(b[0] - settings.blur) < Math.abs(a[0] - settings.blur) ? b : a))[0] : 0;
  const stillCamera = reducedMotion();
  const blurNote = !effectsOn ? tr("High and Ultra quality only") : stillCamera ? tr("Off while motion is reduced") : tr("Fast camera sweeps streak slightly");
  return (
    <Modal onClose={closeBack} width={560}>
      <h3>{tr(projector ? 'Presentation settings' : 'Settings')}</h3>
      {field('access', tr('Language'), seg<Language>(
        LANGUAGES.map((language) => [language, LANGUAGE_NAMES[language]]),
        tr.language,
        setLanguage,
      ))}
      <Tabs<SettingsTab>
        label={tr("Settings")}
        idBase="settings"
        value={tab}
        onChange={showTab}
        items={[
          { id: 'look', label: tr("Look"), icon: 'look' },
          ...(!projector ? [
            { id: 'play', label: tr("Play"), icon: 'play' },
            { id: 'controls', label: tr("Controls"), icon: 'keyboard' },
          ] as const : []),
          { id: 'sound', label: tr("Sound"), icon: 'sound' },
          { id: 'access', label: tr("Access"), icon: 'access' },
        ]}
      />
      <TabPanel page={tab} idBase="settings" tab={tab} className="settings">
        {tab === 'look' && (
          <>
            {field(
              'look',
              tr("Quality"),
              seg<Settings['quality']>([['auto', tr("Auto")], ['low', tr("Low")], ['medium', tr("Medium")], ['high', tr("High")], ['ultra', tr("Ultra")]], settings.quality, (quality) => upd({ quality })),
              <>
                {settings.quality === 'auto' && tr.format('chosenQuality', { quality: tr.copy(QUALITY_NAME[active]) }) + ' '}
                {tr.copy(QUALITY_NOTE[active])}
                {/* (Said with the rest of the note, in the same ink: a second, coloured paragraph made the
                    first tab read as a warning before anything was changed.) */}
                {inGame && " " + tr("A change pauses play for a few seconds while the island is prepared.")}
              </>,
            )}
            {field(
              'look',
              tr("Interface"),
              tiles<Settings['look']>(
                [
                  ['glass', tr("Sea Glass"), 'image'],
                  ['parchment', tr("Parchment"), 'book'],
                ],
                settings.look,
                (look) => upd({ look }),
              ),
              settings.look === 'glass' ? tr("Clear glass over the island that follows the sky: light by day, dark at night.") : tr("Paper panels and wooden buttons, as the first releases looked."),
            )}
            {field(
              'sun',
              tr("Sky"),
              <>
                {tiles<'daytime' | 'dynamic' | 'fixed'>(
                  [
                    ['daytime', tr("Day only"), 'sun'],
                    ['dynamic', tr("Day and night"), 'dayNight'],
                    ['fixed', tr("Set time"), 'clock'],
                  ],
                  skyMode as 'daytime' | 'dynamic' | 'fixed',
                  (m) => upd({ timeOfDay: m === 'fixed' ? (fixedSky ? settings.timeOfDay : 'golden') : m }),
                )}
                {fixedSky && <div className="tiles-sub">{tiles(SKY_FIXED, settings.timeOfDay, (timeOfDay) => upd({ timeOfDay }))}</div>}
              </>,
              settings.timeOfDay === 'dynamic' ? tr("The sun moves with the turns: a full day and night about every ten rounds.") : settings.timeOfDay === 'daytime' ? tr("The sun moves with the turns but never sets.") : tr("The light stays as it is all game."),
            )}
            {field('changing', tr("Weather"), tiles(WEATHER_OPTIONS, settings.weather, (weather) => upd({ weather })), tr.copy(WEATHER_NOTE[settings.weather]))}
            {/* (Below High, why both are off is said once, for the pair, rather than under each.) */}
            <div className={`subgroup${effectsOn ? '' : ' disabled'}`} role="group" aria-label={tr("Camera effects")} aria-describedby={effectsOn ? undefined : 'settings-effects-note'}>
              {!effectsOn && (
                <p className="subgroup-note" id="settings-effects-note">
                  <LineIcon name="lock" size={16} />
                  {tr("High and Ultra quality only")}
                </p>
              )}
              {field('focus', tr("Depth of field"), seg<number>(BLUR_STEPS, blurStep, (blur) => upd({ blur }), !effectsOn), effectsOn ? tr("Softens what is far from the middle of the view.") : undefined)}
              {toggle('motion', tr("Motion blur"), effectsOn ? blurNote : tr("Streaks the view on fast camera sweeps"), settings.motionBlur && effectsOn && !stillCamera, (motionBlur) => upd({ motionBlur }), !effectsOn || stillCamera)}
            </div>
          </>
        )}
        {tab === 'play' && (
          <>
            {!inGame && !projector && <PlayerInterfaceSelector />}
            {field('speed', tr("Animation speed"), seg<number>([[0.6, tr("Relaxed")], [1, tr("Normal")], [1.6, tr("Brisk")], [2.5, tr("Fast")]], settings.animationSpeed, (animationSpeed) => upd({ animationSpeed })))}
            {field(
              'crew',
              tr("Other players"),
              seg<Settings['botPace']>([['quick', tr("Quick")], ['normal', tr("Normal")], ['relaxed', tr("Unhurried")]], settings.botPace, (botPace) => upd({ botPace })),
              tr("How long the others take over each move."),
            )}
            {field(
              'clock',
              tr("Time to answer an offer"),
              seg<Settings['offerTimer']>([[30, tr("30 seconds")], [60, tr("60 seconds")], [0, tr("No limit")]], settings.offerTimer, (offerTimer) => upd({ offerTimer })),
              settings.offerTimer ? tr("Unanswered offers are declined after this long (paused while a window is open).") : tr("Offers wait for your answer, however long you take."),
            )}
            {field('book', tr("Announcements"), seg<Settings['bannerTime']>([['short', tr("Brief")], ['normal', tr("Normal")], ['long', tr("Longer")]], settings.bannerTime, (bannerTime) => upd({ bannerTime })), tr("How long the ribbons across the top stay up."))}
            <div className="toggle-list">
              {toggle('odds', tr("Show odds"), tr("What tiles and building spots yield, as you point or press"), settings.showProbabilities, (showProbabilities) => upd({ showProbabilities }))}
              {toggle('turn', tr("Confirm ending a turn"), tr("End turn asks for a second press"), settings.confirmEndTurn, (confirmEndTurn) => upd({ confirmEndTurn }))}
              {toggle('chat', tr("Mute table talk"), tr("The others’ lines stay in the table talk panel, without bubbles or a badge"), settings.chatMuted, (chatMuted) => upd({ chatMuted }))}
              {toggle('odds', tr("Show the supply’s counts"), tr("How many of each resource are left in the supply"), settings.supplyCounts, (supplyCounts) => upd({ supplyCounts }))}
              {toggle('check', tr("Confirm placements"), tr("A click shows the piece first: click again, or press the button, to place it (touch always asks)"), settings.confirmPlace, (confirmPlace) => upd({ confirmPlace }))}
              {toggle('hand', tr("Pass wagon auctions that can’t reach you"), tr("With Wagon Trains: when nowhere the wagon could go touches your pieces, you pass without being asked"), settings.autoPassWagon, (autoPassWagon) => upd({ autoPassWagon }))}
            </div>
            {field(
              'star',
              tr("Bounty and Learning picks"),
              seg<'ask' | Resource>([['ask', tr("Ask")], ...RESOURCES.map((r): [Resource, string] => [r, tr.copy(CARD_NAMES[r])])], settings.pickResource ?? 'ask', (x) => upd({ pickResource: x === 'ask' ? null : x })),
              settings.pickResource ? tr.format('pickResource', { resource: tr.copy(CARD_NAMES[settings.pickResource]).toLowerCase() }) : tr("With Sea Lanes or the guilds: you choose each time."),
            )}
          </>
        )}
        {tab === 'controls' && <ControlsSettings settings={settings} upd={upd} />}
        {tab === 'sound' && (
          <>
            {/* (Named by what it says, which says what pressing does: a fixed name, "Mute all
                sound", would be read out while the button says "Turn it on".) */}
            {(() => {
              const muteKey = bindHint('mute', settings.keys);
              return (
                <button type="button" className={`mute-btn${muted ? ' on' : ''}`} aria-keyshortcuts={muteKey || undefined} onClick={() => setMuted(!muted)}>
                  <LineIcon name={muted ? 'muted' : 'sound'} size={22} />
                  <Morph>{muted ? tr("Sound is off. Turn it on") : tr("Mute all sound")}</Morph>
                  {muteKey && <kbd aria-hidden>{muteKey}</kbd>}
                </button>
              );
            })()}
            <div className="slider-list">
              {slider('sound', tr("Effects"), settings.sound, (sound) => upd({ sound }), muted)}
              {slider('music', tr("Music and ambience"), settings.music, (music) => upd({ music }), muted)}
            </div>
          </>
        )}
        {tab === 'access' && (
          <>
            {field(
              'textSize',
              tr("Interface size"),
              <div className="seg size-seg">
                {(
                  projector ? PROJECTOR_SCALES.map((k): [number, string] => [k, new Intl.NumberFormat(tr.language, { style: 'percent' }).format(k)]) : [
                    [0.9, tr("Compact")],
                    [1, tr("Standard")],
                    [1.12, tr("Large")],
                    [1.25, tr("Largest")],
                  ] as [number, string][]
                ).map(([k, l], i) => (
                  <button key={k} type="button" className={settings.uiScale === k ? 'on' : ''} aria-pressed={settings.uiScale === k} onClick={() => upd({ uiScale: k })}>
                    <span className="size-glyph" style={{ fontSize: 13 + i * 3 }} aria-hidden>
                      A
                    </span>
                    {tr.copy(l)}
                  </button>
                ))}
              </div>,
              effectiveScale(settings.uiScale) < settings.uiScale ? tr("This window is too small for that size; it applies as far as the window allows.") : undefined,
            )}
            {field('motion', tr("Reduce motion"), seg<Settings['reduceMotion']>([['system', tr("As my device")], ['on', tr("On")], ['off', tr("Off")]], settings.reduceMotion, (reduceMotion) => upd({ reduceMotion })))}
            {field(
              'bright',
              tr("High contrast"),
              seg<Settings['highContrast']>([['system', tr("As my device")], ['on', tr("On")], ['off', tr("Off")]], settings.highContrast, (highContrast) => upd({ highContrast })),
              tr("Solid panels, higher-contrast text and stronger outlines."),
            )}
            {!projector && field(
              'crew',
              tr("Player colours"),
              seg<Settings['palette']>([['standard', tr("Standard")], ['colorblind', tr("Colour-blind safe")]], settings.palette, (palette) => upd({ palette })),
              tr("Told apart with any colour vision in solo games, from your next game. Each player also has a mark of their own."),
            )}
            <div className="toggle-list">{toggle('bright', tr("Bright pieces"), tr("Pieces stay fully lit at night and in shade"), settings.brightPieces, (brightPieces) => upd({ brightPieces }))}</div>
          </>
        )}
      </TabPanel>
      <div className="footer">
        {/* (Every tab's settings, and perhaps a rebuild of the graphics: so it asks once more. Quiet
            until then, apart from Done; its label morphs into the question.) */}
        <button
          type="button"
          className={`btn ghost${resetting ? ' warn' : ' bare'}`}
          onClick={() => {
            if (!resetting) {
              setResetting(true);
              return;
            }
            setResetting(false);
            upd({ ...DEFAULT_SETTINGS });
          }}
          onBlur={() => setResetting(false)}
        >
          <LineIcon name="refresh" size={18} />
          <Morph>{resetting ? tr(projector ? 'Reset presentation settings?' : 'Reset display, game and control settings?') : tr("Reset to defaults")}</Morph>
        </button>
        <span className="footer-gap" aria-hidden />
        <button type="button" className="btn gold" onClick={closeBack}>
          {tr("Done")}
        </button>
      </div>
    </Modal>
  );
}
