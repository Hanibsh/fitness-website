import { Component } from 'react'
import { captureItems, slideItem } from '../lib/setMotion'

// Put beside a list, it makes the list close over whatever gets deleted from it:
//   <SlideClosed ids={posts.map((p) => p.id)} />
// with data-slide-item={id} on each item. Nothing to call from the delete itself,
// so it works the same when the server answers first. Keep it outside anything
// that disappears with the last item.
//
// `scope` says which list this is: when it changes (another day's exercises),
// the difference isn't a delete.
//
// A class because only getSnapshotBeforeUpdate sees the page right before React
// changes it.
export default class SlideClosed extends Component {
  getSnapshotBeforeUpdate(before) {
    const { ids, scope } = this.props
    if (scope !== before.scope || ids.length !== before.ids.length - 1) return null
    const kept = new Set(ids)
    const gone = before.ids.filter((id) => !kept.has(id))
    return gone.length === 1 ? captureItems(slideItem(gone[0])) : null
  }

  componentDidUpdate(_props, _state, motion) {
    motion?.play()
  }

  render() {
    return null
  }
}
