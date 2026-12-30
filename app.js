const HELPER = 'http://127.0.0.1:3455'
const $ = id => document.getElementById(id)
const LABELS = {
  PUBLIC_TO_EVERYONE: 'Everyone', MUTUAL_FOLLOW_FRIENDS: 'Friends',
  FOLLOWER_OF_CREATOR: 'Followers', SELF_ONLY: 'Only me',
}
let creator, tooLong = false, busy = false

function say(text, isError = false) {
  $('message').textContent = text
  $('message').className = isError ? 'error' : ''
  $('message').hidden = !text
  if (text) $('message').scrollIntoView({ block: 'center' })
}

async function helper(path, options) {
  const response = await fetch(HELPER + path, options)
  const data = await response.json()
  if (!response.ok) throw new Error(data.error)
  return data
}

function show(id) {
  for (const x of ['offline', 'login', 'app']) $(x).hidden = x !== id
}

async function start() {
  let account
  try {
    account = await helper('/account')
  } catch (e) {
    show(e instanceof TypeError ? 'offline' : 'login') // fetch throws TypeError when nothing answers
    if (!(e instanceof TypeError)) say(e.message, true)
    return
  }
  if (!account.connected) return show('login')
  creator = account.creator
  $('avatar').src = account.user.avatar_url
  $('name').textContent = account.user.display_name
  $('username').textContent = `Posting to ${creator.creator_nickname} (@${creator.creator_username})`
  $('privacy').replaceChildren(new Option('Choose who can view', ''),
    ...creator.privacy_level_options.map(x => new Option(LABELS[x] ?? x, x)))
  for (const x of ['comment', 'duet', 'stitch']) $(x).disabled = creator[`${x}_disabled`]
  show('app')
  refresh()
}

function refresh() {
  const draft = document.querySelector('[name=mode]:checked').value === 'draft'
  const disclose = $('disclose').checked, own = disclose && $('own').checked, branded = disclose && $('branded').checked
  $('details').hidden = $('consent').hidden = draft
  $('privacy').required = !draft
  $('brands').hidden = !disclose
  $('bc').hidden = !branded
  const onlyMe = [...$('privacy').options].find(x => x.value === 'SELF_ONLY')
  if (onlyMe) {
    onlyMe.disabled = branded
    if (branded && onlyMe.selected) $('privacy').value = ''
  }
  $('brandnote').textContent = branded ? 'Your video will be labeled "Paid partnership". Branded content cannot be set to "Only me".'
    : own ? 'Your video will be labeled "Promotional content".' : 'Choose at least one option to continue.'
  $('submit').textContent = draft ? 'Send draft to TikTok' : 'Post to TikTok'
  $('submit').disabled = busy || (!draft && (tooLong || (disclose && !own && !branded)))
  return { draft, own_brand: own, branded }
}

$('file').onchange = () => {
  const file = $('file').files[0]
  URL.revokeObjectURL($('preview').src)
  tooLong = false
  $('preview').hidden = !file
  if (file) $('preview').src = URL.createObjectURL(file)
  refresh()
}
$('preview').onloadedmetadata = () => {
  tooLong = $('preview').duration > creator.max_video_post_duration_sec
  say(tooLong ? `This video is too long to post. Your limit is ${creator.max_video_post_duration_sec} seconds.` : '', tooLong)
  refresh()
}
$('form').onchange = refresh
$('retry').onclick = start
$('disconnect').onclick = async () => {
  try {
    await helper('/disconnect', { method: 'POST' })
    say('Disconnected. CREED AND EVE no longer has access to your TikTok account.')
    show('login')
  } catch (e) { say(e.message, true) }
}

$('form').onsubmit = async event => {
  event.preventDefault()
  const file = $('file').files[0]
  const options = {
    ...refresh(), name: file.name, title: $('title').value, privacy: $('privacy').value,
    comment: $('comment').checked, duet: $('duet').checked, stitch: $('stitch').checked, ai: $('ai').checked,
  }
  busy = true
  refresh()
  try {
    say('Uploading your video to TikTok...')
    const { publish_id } = await helper('/post?options=' + encodeURIComponent(JSON.stringify(options)), { method: 'POST', body: file })
    say('Uploaded. TikTok is processing it, which may take a few minutes...')
    for (let i = 0; i < 100; i++) {
      const { status, fail_reason } = await helper('/status?id=' + encodeURIComponent(publish_id))
      if (status === 'PUBLISH_COMPLETE') return say('Published. Open TikTok to see it on your profile.')
      if (status === 'SEND_TO_USER_INBOX') return say('Draft sent. Open your TikTok inbox to finish and post it.')
      if (status === 'FAILED') throw new Error('TikTok could not process the video: ' + fail_reason)
      await new Promise(done => setTimeout(done, 3000))
    }
    say('TikTok is still processing the video. Check the TikTok app in a few minutes.')
  } catch (e) {
    say(e instanceof TypeError ? 'Lost contact with the helper app. Check TikTok before trying again.' : e.message, true)
  } finally {
    busy = false
    refresh()
  }
}

if (location.hash.startsWith('#error=')) {
  say(decodeURIComponent(location.hash.slice(7)), true)
  history.replaceState(null, '', location.pathname)
}
start()
