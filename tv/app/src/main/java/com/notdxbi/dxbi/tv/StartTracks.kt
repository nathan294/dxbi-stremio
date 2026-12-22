package com.notdxbi.dxbi.tv

import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import org.json.JSONObject

/**
 * The sound and subtitles a video starts with, for the voices and subtitles chosen in dx.bi's panel.
 * The same rules as the plugin's trackChoice: the original voices rather than a dub, full subtitles
 * rather than the forced ones (signs and foreign lines, made for the dub), the file's own before an
 * addon's. Whatever the viewer picks in the player afterwards stays.
 */
object StartTracks {

    class Track(val lang: String, val label: String = "", val forced: Boolean = false, val extra: Boolean = false, val external: Boolean = false, val start: Boolean = false)

    /** [audio]: its language ("" when nobody knows the title's own); [original]: it's the title's own; [subs]: "" for none */
    class Wanted(val audio: String, val audioName: String, val original: Boolean, val subs: String, val subsName: String, val named: Boolean, val inPicture: Boolean) {
        companion object {
            fun from(o: JSONObject?): Wanted? = o?.let {
                Wanted(it.optString("audio"), it.optString("audioName"), it.optBoolean("original"), it.optString("subs"), it.optString("subsName"), it.optBoolean("named"), it.optBoolean("inPicture"))
            }
        }
    }

    private val EXTRA = Regex("comment|descri|\\bAD\\b|audiovision", RegexOption.IGNORE_CASE)
    private val FORCED = Regex("forc", RegexOption.IGNORE_CASE)
    private val QUEBEC = Regex("vfq|canad|qu[ée]b", RegexOption.IGNORE_CASE)
    private val FRENCH = Regex("fran[cç]ais|french|\\bvff\\b|\\bfr\\b", RegexOption.IGNORE_CASE)
    private val FULL = Regex("full|complet|int[ée]gral", RegexOption.IGNORE_CASE)
    private val DEAF = Regex("sdh|malentendant|\\bsme?\\b|\\bcc\\b|hearing", RegexOption.IGNORE_CASE)
    private val CODES = mapOf("fre" to "fr", "fra" to "fr", "eng" to "en", "jpn" to "ja", "kor" to "ko", "spa" to "es", "ita" to "it", "ger" to "de", "deu" to "de",
        "por" to "pt", "pob" to "pt", "rus" to "ru", "chi" to "zh", "zho" to "zh", "cmn" to "zh", "yue" to "zh", "nb" to "no", "nob" to "no")

    /** "fr" for "fre", "fra", "fr-CA"…; "" when it isn't said */
    fun code(lang: String?): String {
        val l = lang.orEmpty().trim().lowercase().substringBefore('-').substringBefore('_')
        return if (l == "und") "" else CODES[l] ?: l
    }

    private fun quebec(t: Track) = QUEBEC.containsMatchIn(t.label) || t.lang.equals("fr-ca", ignoreCase = true)

    /** The sound to start, or null to leave the player's own choice */
    fun audio(tracks: List<Track>, w: Wanted): Track? {
        val main = tracks.filter { !it.extra && !EXTRA.containsMatchIn(it.label) }
        if (tracks.size < 2) return null
        val own = if (w.audio.isEmpty()) emptyList() else main.filter { code(it.lang) == w.audio }
        if (own.isNotEmpty()) return own.firstOrNull { !quebec(it) } ?: own.first()
        // (without the original's language, anything beats the French dub)
        if (!w.original || w.audio == "fr") return null
        return main.firstOrNull { code(it.lang) == "en" } ?: main.firstOrNull { code(it.lang) !in listOf("", "fr") }
    }

    /** The subtitles to start, or null when there are none in that language */
    fun subtitles(tracks: List<Track>, w: Wanted): Track? {
        val usable = tracks.filter { !it.forced && !it.extra && !FORCED.containsMatchIn(it.label) && !EXTRA.containsMatchIn(it.label) }
        val (added, inside) = usable.partition { it.external }
        val own = inside.filter { code(it.lang) == w.subs || (w.subs == "fr" && code(it.lang).isEmpty() && FRENCH.containsMatchIn(it.label)) }
        own.maxByOrNull { (if (FULL.containsMatchIn(it.label)) 4 else 0) - (if (DEAF.containsMatchIn(it.label)) 2 else 0) - (if (quebec(it)) 1 else 0) }?.let { return it }
        // a release that says it has them, whose only track doesn't say its language
        if (w.named && inside.size == 1 && code(inside[0].lang).isEmpty()) return inside[0]
        // (they're drawn into the picture)
        if (w.inPicture && inside.isEmpty()) return null
        return added.firstOrNull { it.start }
    }

    /** Starts them in [player]. What to tell the viewer when the file hasn't got them, or "" */
    fun apply(player: Player, tracks: Tracks, w: Wanted): String {
        fun list(type: Int) = tracks.groups.filter { it.type == type }.flatMap { g ->
            (0 until g.length).filter { g.isTrackSupported(it) }.map { i ->
                val f = g.getTrackFormat(i)
                val id = f.id.orEmpty()
                Track(
                    f.language.orEmpty(), f.label.orEmpty(),
                    forced = f.selectionFlags and C.SELECTION_FLAG_FORCED != 0,
                    extra = f.roleFlags and (C.ROLE_FLAG_COMMENTARY or C.ROLE_FLAG_DESCRIBES_VIDEO) != 0,
                    external = id.contains("addon:") || id.contains("stream:"),
                    start = f.selectionFlags and C.SELECTION_FLAG_DEFAULT != 0,
                ) to TrackSelectionOverride(g.mediaTrackGroup, i)
            }
        }
        val sounds = list(C.TRACK_TYPE_AUDIO)
        val texts = list(C.TRACK_TYPE_TEXT)
        val change = player.trackSelectionParameters.buildUpon()
        val sound = audio(sounds.map { it.first }, w)
        sounds.firstOrNull { it.first === sound }?.let { change.setOverrideForType(it.second) }
        val said = sounds.map { code(it.first.lang) }
        var missing = if (!w.original && said.isNotEmpty() && said.all { it.isNotEmpty() } && w.audio !in said) "This file has no ${w.audioName} voices" else ""
        val text = if (w.subs.isEmpty()) null else subtitles(texts.map { it.first }, w)
        when {
            w.subs.isEmpty() -> change.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
            text != null -> texts.first { it.first === text }.let { change.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false).setOverrideForType(it.second) }
            !w.inPicture && missing.isEmpty() -> missing = "No ${w.subsName} subtitles found for this video"
        }
        player.trackSelectionParameters = change.build()
        return missing
    }
}
