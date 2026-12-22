package com.notdxbi.dxbi.tv.phone.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.notdxbi.dxbi.tv.phone.LanguageChoices
import com.notdxbi.dxbi.tv.phone.LanguageOption
import com.notdxbi.dxbi.tv.phone.Stremio
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * What Play and Download ask: which voices (VO marks the original ones), which subtitles, and the
 * quality to download, only from what the addons have for this title, with the release that leads to.
 * [quality]: the one to start on, for a download ("" to play). [onGo] gets the quality chosen and
 * whether to always use it; [onList] opens the streams to pick one by hand.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LanguageSheet(
    stremio: Stremio, type: String, id: String, videoId: String, title: String, detail: String?, quality: String = "",
    onList: (() -> Unit)?, onDismiss: () -> Unit, onGo: (quality: String, always: Boolean) -> Unit,
) {
    val download = quality.isNotEmpty()
    val scope = rememberCoroutineScope()
    var view by remember(type, id, videoId) { mutableStateOf<LanguageChoices?>(null) }
    var always by remember { mutableStateOf(false) }
    var going by remember { mutableStateOf(false) }
    LaunchedEffect(type, id, videoId) {
        view = stremio.openLanguages(type, id, videoId, quality)
        // more streams, the original language and the subtitle addons arrive over a few seconds
        while (true) {
            delay(if (view?.loading == false) 1000 else 400)
            stremio.languages()?.let { view = it }
        }
    }
    fun pick(row: String, value: String) { scope.launch { stremio.languages(row, value)?.let { view = it } } }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Dx.Surface) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp)) {
            Column(Modifier.padding(horizontal = Gutter)) {
                Text(title, style = MaterialTheme.typography.titleLarge, color = Dx.Text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (!detail.isNullOrEmpty()) Text(detail, color = Dx.Muted, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            val v = view
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = Gutter)) {
                OptionRow("Voices", v?.audio.orEmpty(), onPick = { pick("audio", it) })
                OptionRow("Subtitles", v?.subs.orEmpty(), onMore = if (v?.more == true) ({ pick("more", "") }) else null, onPick = { pick("subs", it) })
                if (download) OptionRow("Quality", v?.quality.orEmpty(), onPick = { pick("quality", it) })
            }
            // the release it leads to
            Row(
                Modifier.padding(horizontal = Gutter).padding(top = 16.dp).fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Dx.Raised).padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(v?.title ?: "Looking for streams…", color = Dx.Text, style = MaterialTheme.typography.titleSmall)
                    if (!v?.detail.isNullOrEmpty()) Text(v?.detail.orEmpty(), color = Dx.Muted, style = MaterialTheme.typography.bodySmall)
                }
                if (v == null || v.loading) CircularProgressIndicator(color = Dx.Accent, modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
            }
            if (download) Row(Modifier.padding(horizontal = 6.dp).clickable { always = !always }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(always, { always = it }, colors = CheckboxDefaults.colors(checkedColor = Dx.Accent))
                Text("Always use this quality", color = Dx.Muted, style = MaterialTheme.typography.bodySmall)
            }
            Button(
                onClick = {
                    going = true
                    scope.launch {
                        stremio.keepLanguages(id)
                        onGo(v?.quality?.firstOrNull { it.on }?.value.orEmpty(), always)
                    }
                },
                enabled = v?.ready == true && !going,
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color.Black, disabledContainerColor = Dx.Raised, disabledContentColor = Dx.Faint),
                shape = RoundedCornerShape(6.dp),
                modifier = Modifier.padding(horizontal = Gutter).padding(top = 14.dp).fillMaxWidth().height(48.dp),
            ) {
                Icon(if (download) Icons.Filled.Download else Icons.Filled.PlayArrow, contentDescription = null)
                Spacer(Modifier.width(6.dp))
                Text(if (download) "Download" else "Play", style = MaterialTheme.typography.labelLarge)
            }
            if (onList != null) TextButton(onClick = onList, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                Text(if (download) "Choose the source myself" else "See every stream", color = Dx.Muted)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OptionRow(name: String, options: List<LanguageOption>, onMore: (() -> Unit)? = null, onPick: (String) -> Unit) {
    Text(name, color = Dx.Muted, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 16.dp, bottom = 8.dp))
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        options.forEach { o -> Choice(o.label, o.note, o.on) { onPick(o.value) } }
        if (onMore != null) Choice("More…", "", false, onMore)
    }
}

@Composable
private fun Choice(label: String, note: String, on: Boolean, onClick: () -> Unit) {
    Row(
        Modifier.clip(RoundedCornerShape(50)).background(if (on) Color.White else Dx.Raised).border(1.dp, if (on) Color.White else Dx.Line, RoundedCornerShape(50))
            .clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = if (on) Color.Black else Dx.Text, style = MaterialTheme.typography.labelMedium, maxLines = 1)
        if (note.isNotEmpty()) {
            Spacer(Modifier.width(6.dp))
            Text(note, color = if (on) Color.Black.copy(alpha = 0.6f) else Dx.Muted, style = MaterialTheme.typography.bodySmall, maxLines = 1)
        }
    }
}
