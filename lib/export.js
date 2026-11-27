// Reads Instagram's "Download your information" JSON files. Sends nothing anywhere.

function usernameOf(entry) {
  const item = entry?.string_list_data?.[0];
  const fromLink = item?.href?.match(/instagram\.com\/(?:_u\/)?([A-Za-z0-9._]+)/)?.[1];
  const name = item?.value || entry?.title || fromLink;
  return typeof name === 'string' && /^[A-Za-z0-9._]+$/.test(name) ? name.toLowerCase() : null;
}

// files: [{ name, text }]
export function readExport(files) {
  const followers = new Set();
  const following = new Set();
  let followerFiles = 0;
  let followingFiles = 0;

  for (const { name, text } of files) {
    const isFollowers = /^followers(_\d+)?\.json$/i.test(name);
    const isFollowing = /^following(_\d+)?\.json$/i.test(name);
    if (!isFollowers && !isFollowing) continue;
    const json = JSON.parse(text);
    const entries = Array.isArray(json) ? json : isFollowing ? json.relationships_following : json.relationships_followers;
    if (!Array.isArray(entries)) throw new Error(`${name} is not in the expected format.`);
    for (const entry of entries) {
      const username = usernameOf(entry);
      // An unread follower would look like a non-follower, so refuse the whole file.
      if (!username) throw new Error(`Could not read an entry in ${name}. Nothing was imported.`);
      (isFollowers ? followers : following).add(username);
    }
    if (isFollowers) followerFiles++;
    else followingFiles++;
  }

  if (!followerFiles || !followingFiles || !followers.size || !following.size) {
    throw new Error('Select following.json AND every followers_*.json file together (JSON format, All time).');
  }
  return {
    followingCount: following.size,
    followerCount: followers.size,
    notFollowingBack: [...following].filter((u) => !followers.has(u)).map((u) => ({ id: u, username: u })),
  };
}
