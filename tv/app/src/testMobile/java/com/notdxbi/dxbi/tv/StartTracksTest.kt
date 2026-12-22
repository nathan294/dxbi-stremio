package com.notdxbi.dxbi.tv

import com.notdxbi.dxbi.tv.StartTracks.Track
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

class StartTracksTest {
    private fun wanted(audio: String = "en", original: Boolean = true, subs: String = "fr", named: Boolean = false, inPicture: Boolean = false) =
        StartTracks.Wanted(audio, audio, original, subs, subs, named, inPicture)

    private val vff = Track("fr", "VFF")
    private val vfq = Track("fr-CA", "VFQ")
    private val vo = Track("en", "English")
    private val comments = Track("en", "Commentary by the director")

    @Test
    fun `the original voices rather than the dub`() {
        assertSame(vo, StartTracks.audio(listOf(vff, comments, vo), wanted()))
        assertSame(vff, StartTracks.audio(listOf(vfq, vff, vo), wanted(audio = "fr", original = false)))
    }

    @Test
    fun `without the original's language, anything but the French dub`() {
        val korean = Track("ko")
        assertSame(korean, StartTracks.audio(listOf(vff, korean), wanted(audio = "")))
    }

    @Test
    fun `voices the file hasn't got leave the player's own`() {
        assertNull(StartTracks.audio(listOf(vo, Track("es")), wanted(audio = "fr", original = false)))
        assertNull(StartTracks.audio(listOf(vo), wanted()))
    }

    @Test
    fun `full subtitles in the file, never the forced ones`() {
        val forced = Track("fr", "", forced = true)
        val named = Track("fr", "French Forced")
        val full = Track("fre", "Français complet")
        val added = Track("fr", "French", external = true, start = true)
        assertSame(full, StartTracks.subtitles(listOf(forced, named, full, added), wanted()))
        assertSame(added, StartTracks.subtitles(listOf(forced, named, added), wanted()))
        assertNull(StartTracks.subtitles(listOf(forced, named), wanted()))
    }

    @Test
    fun `a named release's only track, and subtitles drawn into the picture`() {
        val unsaid = Track("und")
        val added = Track("fr", "French", external = true, start = true)
        assertSame(unsaid, StartTracks.subtitles(listOf(unsaid, added), wanted(named = true)))
        assertSame(added, StartTracks.subtitles(listOf(unsaid, added), wanted()))
        assertNull(StartTracks.subtitles(listOf(added), wanted(inPicture = true)))
    }

    @Test
    fun codes() = assertEquals(listOf("fr", "fr", "ja", "", "pt"), listOf("fre", "fr-CA", "jpn", "und", "pob").map(StartTracks::code))
}
