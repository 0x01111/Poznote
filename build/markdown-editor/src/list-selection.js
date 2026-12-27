// Rich text: a selection of several lines that starts at the text of a list
// item takes the marker of that item with it (discussion #1903).
//
// That view keeps the caret out of the marker, so a selection of a whole list
// started after its first "1. " and held the markers of all the other items:
// it was drawn without the first number, and copied "a / 2. b / 3. c", a
// paragraph with a list under it. Only a list at the very start of the note,
// or a selection that began on the empty line above, came out whole.
//
// The selection itself is not moved: what is drawn (selection-inset.js) and
// what is copied (copy-links.js) start at the marker. Deleting, cutting or
// typing over it still leaves the item in place, emptied, as in a word
// processor. Within one item, the text alone is selected and copied: that is
// how a word or a sentence is taken out of a list.

import { EditorState } from '@codemirror/state'
import { listItemOfLine } from './lettered-list.js'

const TASK_BOX_RE = /^\[[ xX]\](?:[ \t]+|$)/
const LIST_LINE_RE = /^(?:[-*+]|\d{1,9}[.)]|\d{1,9}(?:\.\d{1,9})+\.|[aAiI][.)])[ \t]+\S/
const HIDDEN_OPENING_RE = /^(?:[*_]{1,3}|~~|==|`|\[\[?|<u>|<span [^>]*>)*$/

function syntaxHidden() {
  return !(document.body && document.body.getAttribute('data-markdown-live-syntax') === '1')
}

// Where the text of an item starts, after the box of a task
function itemTextFrom(state, line, item) {
  const box = item.node.getChild('Task') ? TASK_BOX_RE.exec(line.text.slice(item.textFrom - line.from)) : null
  return item.textFrom + (box ? box[0].length : 0)
}

// The item whose marker goes with the selection [from, to], null if none
export function itemSelectedFrom(state, from, to) {
  if (from >= to || !syntaxHidden()) return null
  const line = state.doc.lineAt(from)
  if (to <= line.to) return null
  const item = listItemOfLine(state, line)
  if (!item) return null
  // (behind syntax out of sight too: a selection that starts at the first word
  // of the item starts past its "**" or its "[")
  const textFrom = itemTextFrom(state, line, item)
  return from >= textFrom && HIDDEN_OPENING_RE.test(state.sliceDoc(textFrom, from)) ? { ...item, line } : null
}

// The text copied for a selection that starts at such an item. A nested list
// is copied from the margin: pasted with the spaces it is set in by, it would
// be code.
export function outdentCopiedItems(text, item) {
  if (item.quote || !item.indent) return text
  const [first, ...rest] = text.split('\n')
  if (rest.some(line => line.trim() && !line.startsWith(item.indent))) return text
  return [first, ...rest.map(line => line.slice(item.indent.length))].join('\n')
}

// A list pasted in place of all the text of an item (an empty one, or one
// whose text is selected) takes the place of the item: its first marker was
// pasted after the one already there ("1. 1. a").
export const pasteListOverItem = EditorState.transactionFilter.of(transaction => {
  if (!transaction.docChanged || !syntaxHidden() || !transaction.isUserEvent('input.paste')) return transaction
  let only = null
  let count = 0
  transaction.changes.iterChanges((from, to, fromB, toB, insert) => { only = { from, to, insert }; count++ })
  if (count !== 1 || !LIST_LINE_RE.test(only.insert.line(1).text)) return transaction
  const state = transaction.startState
  const line = state.doc.lineAt(only.from)
  const item = listItemOfLine(state, line)
  if (!item || only.from !== itemTextFrom(state, line, item) || only.to !== state.doc.lineAt(only.to).to) return transaction
  // (the lines after the first are set in as the item is)
  const insert = only.insert.toString().replace(/\n(?=[^\n])/g, '\n' + item.quote + item.indent)
  return {
    changes: { from: item.markFrom, to: only.to, insert },
    selection: { anchor: item.markFrom + insert.length },
    userEvent: 'input.paste',
    scrollIntoView: true
  }
})
