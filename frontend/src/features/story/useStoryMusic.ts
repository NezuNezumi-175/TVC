import { useEffect, useRef, useState } from 'react'
import storyMusicUrl from '../../assets/audio/maou_bgm_piano10.mp3'

const MUSIC_SETTING_KEY = 'cvc:story-music-enabled'

function readMusicSetting(): boolean {
  return window.localStorage.getItem(MUSIC_SETTING_KEY) !== 'off'
}

export function useStoryMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [enabled, setEnabled] = useState(readMusicSetting)

  useEffect(() => {
    const audio = new Audio(storyMusicUrl)
    audio.loop = true
    audio.volume = 0.35
    audioRef.current = audio

    return () => {
      audio.pause()
      audio.currentTime = 0
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (enabled) {
      void audio.play().catch(() => undefined)
    } else {
      audio.pause()
    }
    window.localStorage.setItem(MUSIC_SETTING_KEY, enabled ? 'on' : 'off')
  }, [enabled])

  return { musicEnabled: enabled, toggleMusic: () => setEnabled((value) => !value) }
}
