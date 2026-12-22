package com.notdxbi.dxbi.tv.phone

import org.junit.Assert.assertEquals
import org.junit.Test

class ContinueTest {
    private fun episode(type: String, id: String, video: String?) = Continue(Title(id, type, "Show"), 0.4f, video, 0).episode

    @Test
    fun namesTheEpisodeFromTheVideosId() {
        assertEquals("S1 E3", episode("series", "tt2", "tt2:1:3"))
        assertEquals("no season in Kitsu's ids", "E5", episode("series", "kitsu:123", "kitsu:123:5"))
        assertEquals("the addon's own id for the show", "S2 E4", episode("series", "tmdb:1399", "tt0944947:2:4"))
    }

    @Test
    fun saysNothingWhenThereIsNoEpisodeToName() {
        assertEquals(null, episode("movie", "tt1", "tt1"))
        assertEquals(null, episode("series", "tt2", null))
        assertEquals(null, episode("series", "tt2", "tt2"))
        assertEquals(null, episode("series", "yt:abc", "yt:abc:some-video"))
    }
}
