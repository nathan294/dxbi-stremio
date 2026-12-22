package com.notdxbi.dxbi.tv.phone.ui

import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectDragGesturesAfterLongPress
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput

/**
 * Rows of a LazyColumn dragged into another order. The list's items are the rows alone, one per key and
 * all as tall as each other; the order changes as the finger passes them, and [onDrop] says it's final.
 */
class RowDrag(internal val list: LazyListState, private val keys: () -> List<String>, private val onMove: (List<String>) -> Unit, private val onDrop: () -> Unit) {
    /** The row under the finger */
    var held by mutableStateOf<String?>(null)
        private set

    /** Where its top is on screen: the finger decides, whatever the list does under it */
    private var top by mutableFloatStateOf(0f)

    private fun item(key: String?) = list.layoutInfo.visibleItemsInfo.firstOrNull { it.key == key }

    /** How far a row is drawn from its place in the list */
    fun shift(key: String): Float = if (key != held) 0f else item(key)?.let { top - it.offset } ?: 0f

    internal fun start(key: String) {
        top = item(key)?.offset?.toFloat() ?: return
        held = key
    }

    internal fun drag(by: Float) {
        if (held == null) return
        top += by
        settle()
    }

    /** The held row takes the place of the one its middle is over */
    private fun settle() {
        val row = item(held) ?: return
        val now = keys()
        // (the last move isn't laid out yet: the places below are the old ones)
        if (now.getOrNull(row.index) != held) return
        val middle = top + row.size / 2f
        val rows = list.layoutInfo.visibleItemsInfo
        val over = rows.firstOrNull { middle >= it.offset && middle < it.offset + it.size }
            ?: (if (middle < rows.first().offset) rows.first() else rows.last())
        if (over.index == row.index) return
        // The list keeps its first visible row in place, by key: moving that one would scroll the list with it
        list.requestScrollToItem(list.firstVisibleItemIndex, list.firstVisibleItemScrollOffset)
        onMove(now.toMutableList().apply { add(over.index, removeAt(row.index)) })
    }

    internal fun end() {
        if (held == null) return
        held = null
        onDrop()
    }

    /** One frame of scrolling when the row is held near the top or bottom ([edge], in pixels) */
    internal suspend fun scroll(edge: Float) {
        val row = item(held) ?: return
        val view = list.layoutInfo
        val above = view.viewportStartOffset + edge - top
        val below = top + row.size - (view.viewportEndOffset - edge)
        val by = if (above > 0) -above else if (below > 0) below else 0f
        if (by != 0f) list.scrollBy((by / 5f).coerceIn(-edge / 3f, edge / 3f))
        settle()
    }
}

/** [keys]: the rows' order now. [onMove]: their order as one is dragged. [onDrop]: let go */
@Composable
fun rememberRowDrag(list: LazyListState, keys: List<String>, edge: Float, onMove: (List<String>) -> Unit, onDrop: () -> Unit): RowDrag {
    val now by rememberUpdatedState(keys)
    val move by rememberUpdatedState(onMove)
    val drop by rememberUpdatedState(onDrop)
    val drag = remember(list) { RowDrag(list, { now }, { move(it) }, { drop() }) }
    LaunchedEffect(drag, drag.held) {
        while (drag.held != null) {
            withFrameNanos { }
            drag.scroll(edge)
        }
    }
    return drag
}

/** The handle of the row [key]: dragging it moves the row at once */
fun Modifier.dragHandle(drag: RowDrag, key: String) = pointerInput(drag, key) {
    detectDragGestures(onDragStart = { drag.start(key) }, onDragEnd = drag::end, onDragCancel = drag::end) { change, by ->
        change.consume()
        drag.drag(by.y)
    }
}

/** The rest of the row [key]: held a moment first, so the list still scrolls */
fun Modifier.dragAfterHold(drag: RowDrag, key: String, onHold: () -> Unit) = pointerInput(drag, key) {
    detectDragGesturesAfterLongPress(onDragStart = { onHold(); drag.start(key) }, onDragEnd = drag::end, onDragCancel = drag::end) { change, by ->
        change.consume()
        drag.drag(by.y)
    }
}
