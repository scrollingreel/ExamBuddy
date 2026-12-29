import asyncio
import json
import os
import re
from typing import Any, Dict, List, Optional
from urllib.parse import quote_plus

import httpx

YT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": "CONSENT=YES+cb.20210328-17-p0.en+FX+999; SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg",
}

INNERTUBE_CONTEXT = {
    "client": {
        "clientName": "WEB",
        "clientVersion": "2.20240501.00.00",
        "hl": "en",
        "gl": "US",
    }
}


def _extract_yt_initial_data(html: str) -> Optional[Dict[str, Any]]:
    match = re.search(r"var ytInitialData = (\{.*?\});</script>", html)
    if not match:
        return None
    try:
        return json.loads(match.group(1))
    except Exception:
        return None


def _parse_int_from_text(text: str) -> int:
    if not text:
        return 0
    cleaned = text.replace(",", "").strip().upper()
    # Handle compact numbers like 1.2M, 450K, 12B
    m = re.search(r"([\d.]+)\s*([KMB])?", cleaned)
    if not m:
        return 0
    num = float(m.group(1))
    suffix = m.group(2)
    if suffix == "K":
        num *= 1_000
    elif suffix == "M":
        num *= 1_000_000
    elif suffix == "B":
        num *= 1_000_000_000
    return int(num)


def _find_all_by_key(obj: Any, target_key: str) -> List[Any]:
    results = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == target_key:
                results.append(v)
            else:
                results.extend(_find_all_by_key(v, target_key))
    elif isinstance(obj, list):
        for item in obj:
            results.extend(_find_all_by_key(item, target_key))
    return results


def _parse_lockup_playlist(vm: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    playlist_id = vm.get("contentId")
    if not playlist_id or not isinstance(playlist_id, str):
        return None

    meta = vm.get("metadata", {}).get("lockupMetadataViewModel", {})
    title = meta.get("title", {}).get("content") or "Untitled Playlist"

    channel_name = "YouTube"
    rows = meta.get("metadata", {}).get("contentMetadataViewModel", {}).get("metadataRows", [])
    if rows and isinstance(rows, list):
        first_parts = rows[0].get("metadataParts", [])
        if first_parts:
            channel_name = first_parts[0].get("text", {}).get("content") or channel_name

    thumb_sources = (
        vm.get("contentImage", {})
        .get("collectionThumbnailViewModel", {})
        .get("primaryThumbnail", {})
        .get("thumbnailViewModel", {})
        .get("image", {})
        .get("sources", [])
    )
    thumbnail_url = thumb_sources[-1].get("url") if thumb_sources else f"https://i.ytimg.com/vi/default/hqdefault.jpg"

    video_count = 0
    overlays = (
        vm.get("contentImage", {})
        .get("collectionThumbnailViewModel", {})
        .get("primaryThumbnail", {})
        .get("thumbnailViewModel", {})
        .get("overlays", [])
    )
    for ov in overlays:
        badges = ov.get("thumbnailOverlayBadgeViewModel", {}).get("thumbnailBadges", [])
        for b in badges:
            txt = b.get("thumbnailBadgeViewModel", {}).get("text", "")
            cnt = _parse_int_from_text(txt)
            if cnt > 0:
                video_count = cnt
                break

    return {
        "playlist_id": playlist_id,
        "title": title,
        "channel_name": channel_name,
        "thumbnail_url": thumbnail_url,
        "video_count": video_count,
    }


def _parse_legacy_playlist(pr: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    playlist_id = pr.get("playlistId")
    if not playlist_id:
        return None
    title = pr.get("title", {}).get("simpleText") or "Untitled Playlist"
    runs = pr.get("shortBylineText", {}).get("runs", [])
    channel_name = runs[0].get("text") if runs else "YouTube"
    thumbs = pr.get("thumbnails", [])
    thumbnail_url = ""
    if thumbs and thumbs[0].get("thumbnails"):
        thumbnail_url = thumbs[0]["thumbnails"][-1].get("url", "")
    video_count = _parse_int_from_text(str(pr.get("videoCount", "0")))
    return {
        "playlist_id": playlist_id,
        "title": title,
        "channel_name": channel_name,
        "thumbnail_url": thumbnail_url,
        "video_count": video_count,
    }


async def _fetch_video_stats(client: httpx.AsyncClient, video_id: str) -> Dict[str, int]:
    try:
        text = ""
        api_resp = await client.post(
            "https://www.youtube.com/youtubei/v1/next",
            json={"context": INNERTUBE_CONTEXT, "videoId": video_id},
            timeout=10.0,
        )
        if api_resp.status_code == 200:
            text = api_resp.text
        else:
            resp = await client.get(f"https://www.youtube.com/watch?v={video_id}", timeout=10.0)
            if resp.status_code == 200:
                text = resp.text

        if not text:
            return {"views": 0, "likes": 0}

        views_match = re.search(r'"viewCount":"(\d+)"', text)
        views = int(views_match.group(1)) if views_match else 0
        if views == 0:
            v_text = re.search(r'"viewCountText":\{"simpleText":"([\d,]+)\s+views"', text)
            if v_text:
                views = _parse_int_from_text(v_text.group(1))

        likes = 0
        likes_match = re.search(r'"likeCount":(\d+)', text)
        if likes_match:
            likes = int(likes_match.group(1))
        else:
            along_match = re.search(r"along with ([\d,]+) other", text)
            if along_match:
                likes = _parse_int_from_text(along_match.group(1))
            else:
                acc_match = re.search(r'"label":"([\d,]+)\s+likes"', text)
                if acc_match:
                    likes = _parse_int_from_text(acc_match.group(1))
                else:
                    toggle_match = re.search(r'"likeButtonViewModel".*?"title":"([\d,.]+[KMB]?)"', text)
                    if toggle_match:
                        likes = _parse_int_from_text(toggle_match.group(1))
        return {"views": views, "likes": likes}
    except Exception:
        return {"views": 0, "likes": 0}


def _extract_videos_from_playlist_data(data: Dict[str, Any]) -> List[Dict[str, Any]]:
    videos: List[Dict[str, Any]] = []
    seen_ids = set()

    for idx, rv in enumerate(_find_all_by_key(data, "playlistVideoRenderer")):
        vid = rv.get("videoId")
        if not vid or vid in seen_ids:
            continue
        seen_ids.add(vid)
        title_runs = rv.get("title", {}).get("runs", [])
        v_title = (
            title_runs[0].get("text")
            if title_runs
            else rv.get("title", {}).get("simpleText", f"Lesson {len(videos) + 1}")
        )
        duration = rv.get("lengthText", {}).get("simpleText", "")
        thumbs = rv.get("thumbnail", {}).get("thumbnails", [])
        thumb = thumbs[-1].get("url") if thumbs else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
        videos.append({
            "video_id": vid,
            "video_title": v_title,
            "duration": duration,
            "thumbnail_url": thumb,
            "position": len(videos),
        })

    for vm in _find_all_by_key(data, "lockupViewModel"):
        if vm.get("contentType") != "LOCKUP_CONTENT_TYPE_VIDEO":
            continue
        vid = vm.get("contentId")
        if not vid or not isinstance(vid, str) or vid in seen_ids:
            continue
        seen_ids.add(vid)
        meta = vm.get("metadata", {}).get("lockupMetadataViewModel", {})
        v_title = meta.get("title", {}).get("content") or f"Lesson {len(videos) + 1}"

        thumb_vm = vm.get("contentImage", {}).get("thumbnailViewModel", {})
        sources = thumb_vm.get("image", {}).get("sources", [])
        thumb = sources[-1].get("url") if sources else f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"

        duration = ""
        for ov in thumb_vm.get("overlays", []):
            badges = (
                ov.get("thumbnailBottomOverlayViewModel", {}).get("badges", [])
                or ov.get("thumbnailOverlayBadgeViewModel", {}).get("thumbnailBadges", [])
            )
            for b in badges:
                txt = b.get("thumbnailBadgeViewModel", {}).get("text", "")
                if txt and ":" in txt:
                    duration = txt
                    break
            if duration:
                break

        videos.append({
            "video_id": vid,
            "video_title": v_title,
            "duration": duration,
            "thumbnail_url": thumb,
            "position": len(videos),
        })

    return videos


async def _fetch_playlist_json(client: httpx.AsyncClient, playlist_id: str) -> Optional[Dict[str, Any]]:
    try:
        api_resp = await client.post(
            "https://www.youtube.com/youtubei/v1/browse",
            json={"context": INNERTUBE_CONTEXT, "browseId": f"VL{playlist_id}"},
            timeout=15.0,
        )
        if api_resp.status_code == 200:
            data = api_resp.json()
            if _extract_videos_from_playlist_data(data):
                return data
    except Exception:
        pass

    try:
        resp = await client.get(f"https://www.youtube.com/playlist?list={playlist_id}", timeout=15.0)
        if resp.status_code == 200:
            return _extract_yt_initial_data(resp.text)
    except Exception:
        pass
    return None


async def fetch_playlist_details(playlist_id: str) -> Dict[str, Any]:
    async with httpx.AsyncClient(headers=YT_HEADERS, follow_redirects=True) as client:
        data = await _fetch_playlist_json(client, playlist_id)
        if not data:
            return {"videos": [], "total_views": 0, "total_likes": 0, "title": "", "channel_name": ""}

        header = data.get("header", {}).get("playlistHeaderRenderer", {})
        pl_title = header.get("title", {}).get("simpleText", "")
        owner_runs = header.get("ownerText", {}).get("runs", [])
        channel_name = owner_runs[0].get("text", "") if owner_runs else ""
        header_views_text = header.get("viewCountText", {}).get("simpleText", "")
        total_views = _parse_int_from_text(header_views_text)

        videos = _extract_videos_from_playlist_data(data)

        total_likes = 0
        if videos:
            # Sample up to first 3 videos concurrently to estimate engagement likes & fallback views
            sample = videos[:3]
            stats_list = await asyncio.gather(*[_fetch_video_stats(client, v["video_id"]) for v in sample])
            sample_likes = sum(s["likes"] for s in stats_list)
            sample_views = sum(s["views"] for s in stats_list)
            if len(sample) > 0:
                avg_likes = sample_likes / len(sample)
                total_likes = int(avg_likes * len(videos))
                if total_views == 0 and sample_views > 0:
                    total_views = int((sample_views / len(sample)) * len(videos))

        return {
            "title": pl_title,
            "channel_name": channel_name,
            "total_views": total_views,
            "total_likes": total_likes,
            "videos": videos,
        }


async def _enrich_playlist_candidate(client: httpx.AsyncClient, candidate: Dict[str, Any]) -> Dict[str, Any]:
    pid = candidate["playlist_id"]
    try:
        data = await _fetch_playlist_json(client, pid)
        if not data:
            return {**candidate, "total_views": 0, "total_likes": 0}

        header = data.get("header", {}).get("playlistHeaderRenderer", {})
        total_views = _parse_int_from_text(header.get("viewCountText", {}).get("simpleText", ""))

        videos = _extract_videos_from_playlist_data(data)
        video_count = candidate.get("video_count") or len(videos)
        first_vid = videos[0]["video_id"] if videos else None

        total_likes = 0
        if first_vid:
            stats = await _fetch_video_stats(client, first_vid)
            # Estimate playlist likes from first video's like count scaled gently by playlist size
            total_likes = stats["likes"] * max(1, min(video_count, 20)) // 2 if video_count > 1 else stats["likes"]
            if total_views == 0 and stats["views"] > 0:
                total_views = stats["views"] * max(1, min(video_count, 10))

        return {
            **candidate,
            "video_count": video_count,
            "total_views": total_views,
            "total_likes": total_likes,
        }
    except Exception:
        return {**candidate, "total_views": 0, "total_likes": 0}


async def search_youtube_playlists(query: str, limit: int = 8) -> List[Dict[str, Any]]:
    async with httpx.AsyncClient(headers=YT_HEADERS, follow_redirects=True) as client:
        data = None
        # Primary: YouTube InnerTube JSON API (no API key required, avoids HTML consent walls)
        try:
            api_resp = await client.post(
                "https://www.youtube.com/youtubei/v1/search",
                json={"context": INNERTUBE_CONTEXT, "query": query, "params": "EgIQAw%3D%3D"},
                timeout=15.0,
            )
            if api_resp.status_code == 200:
                data = api_resp.json()
        except Exception:
            data = None

        # Fallback: HTML page ytInitialData
        if not data:
            encoded = quote_plus(query)
            url = f"https://www.youtube.com/results?search_query={encoded}&sp=EgIQAw%253D%253D"
            resp = await client.get(url, timeout=15.0)
            if resp.status_code == 200:
                data = _extract_yt_initial_data(resp.text)

        if not data:
            return []

        candidates: List[Dict[str, Any]] = []
        seen_pids = set()

        for vm in _find_all_by_key(data, "lockupViewModel"):
            parsed = _parse_lockup_playlist(vm)
            if parsed and parsed["playlist_id"] not in seen_pids:
                seen_pids.add(parsed["playlist_id"])
                candidates.append(parsed)

        for pr in _find_all_by_key(data, "playlistRenderer"):
            parsed = _parse_legacy_playlist(pr)
            if parsed and parsed["playlist_id"] not in seen_pids:
                seen_pids.add(parsed["playlist_id"])
                candidates.append(parsed)

        candidates = candidates[:limit]
        enriched = await asyncio.gather(*[_enrich_playlist_candidate(client, c) for c in candidates])

        # Rank by engagement: views + weighted likes
        ranked = sorted(
            enriched,
            key=lambda x: (x.get("total_views", 0) + x.get("total_likes", 0) * 10),
            reverse=True,
        )
        return ranked


def _fallback_milestones(videos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    chunk_size = max(3, min(6, (len(videos) + 3) // 4)) if videos else 1
    milestones = []
    for i in range(0, len(videos), chunk_size):
        chunk = videos[i : i + chunk_size]
        mod_num = (i // chunk_size) + 1
        milestones.append({
            "module": f"Module {mod_num}: Lessons {i + 1}–{i + len(chunk)}",
            "description": f"Complete lessons {i + 1} to {i + len(chunk)} and pass their topic quizzes.",
            "video_ids": [v["video_id"] for v in chunk],
        })
    return milestones


async def generate_roadmap_milestones(topic: str, playlist_title: str, videos: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not videos:
        return []

    api_key = os.getenv("GENAI_API_KEY")
    if not api_key:
        return _fallback_milestones(videos)

    try:
        import google.generativeai as genai

        genai.configure(api_key=api_key)
        model = genai.GenerativeModel("gemini-1.5-flash")

        video_lines = "\n".join(
            f"{v['position'] + 1}. [{v['video_id']}] {v['video_title']}"
            for v in videos[:60]
        )
        prompt = (
            f"You are creating a structured study roadmap for '{topic}' using the YouTube playlist '{playlist_title}'.\n"
            f"Group ALL the videos below in order into 3 to 6 logical learning modules.\n"
            f"Return ONLY valid JSON (no markdown fences) as an array of objects with keys:\n"
            f'"module" (string), "description" (1 short sentence), "video_ids" (array of video_id strings in order).\n\n'
            f"Videos:\n{video_lines}"
        )

        response = await asyncio.to_thread(model.generate_content, prompt)
        raw = response.text.strip()
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.MULTILINE).strip()
        parsed = json.loads(raw)
        if isinstance(parsed, list) and parsed:
            # Ensure any remaining videos beyond 60 are appended
            covered = {vid for m in parsed for vid in m.get("video_ids", [])}
            remaining = [v["video_id"] for v in videos if v["video_id"] not in covered]
            if remaining:
                parsed.append({
                    "module": "Advanced & Additional Lessons",
                    "description": "Continue with the remaining lessons in the playlist.",
                    "video_ids": remaining,
                })
            return parsed
    except Exception as e:
        print(f"Gemini roadmap fallback used: {e}")

    return _fallback_milestones(videos)


def _fallback_quiz(topic: str, video_title: str) -> List[Dict[str, Any]]:
    return [
        {
            "question": f"What is the primary focus of '{video_title}' in {topic}?",
            "options": [
                f"Core concepts and practical understanding of {video_title}",
                "Unrelated hardware assembly",
                "Only historical trivia without application",
                "None of the above",
            ],
            "correct_index": 0,
            "explanation": f"This lesson covers the core concepts and practical details of {video_title}.",
        },
        {
            "question": f"Which approach best reinforces what you learned in '{video_title}'?",
            "options": [
                "Skipping practice exercises",
                "Applying the concepts to small examples and reviewing key definitions",
                "Memorizing titles without understanding",
                "Ignoring edge cases",
            ],
            "correct_index": 1,
            "explanation": "Applying concepts to examples and reviewing definitions builds lasting understanding.",
        },
        {
            "question": f"Why is '{video_title}' important in a {topic} roadmap?",
            "options": [
                "It builds foundational knowledge needed for upcoming modules",
                "It replaces the need for the entire course",
                "It is unrelated to problem solving",
                "It only applies to deprecated systems",
            ],
            "correct_index": 0,
            "explanation": "Each lesson in the roadmap builds the foundation for later topics.",
        },
    ]


async def generate_video_quiz(topic: str, video_title: str) -> List[Dict[str, Any]]:
    api_key = os.getenv("GENAI_API_KEY")
    if not api_key:
        return _fallback_quiz(topic, video_title)

    try:
        import google.generativeai as genai

        genai.configure(api_key=api_key)
        model = genai.GenerativeModel("gemini-1.5-flash")

        prompt = (
            f"Create a 4-question multiple-choice quiz to test a student's understanding after watching a video titled:\n"
            f"'{video_title}' (Course topic: '{topic}').\n"
            f"Return ONLY valid JSON (no markdown fences) as an array of 4 objects, each with:\n"
            f'- "question": string\n'
            f'- "options": array of exactly 4 strings\n'
            f'- "correct_index": integer (0, 1, 2, or 3)\n'
            f'- "explanation": 1-sentence explanation of the correct answer'
        )

        response = await asyncio.to_thread(model.generate_content, prompt)
        raw = response.text.strip()
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.MULTILINE).strip()
        parsed = json.loads(raw)
        if isinstance(parsed, list) and len(parsed) >= 1:
            valid = []
            for q in parsed:
                if (
                    isinstance(q, dict)
                    and isinstance(q.get("question"), str)
                    and isinstance(q.get("options"), list)
                    and len(q["options"]) == 4
                    and isinstance(q.get("correct_index"), int)
                    and 0 <= q["correct_index"] < 4
                ):
                    valid.append({
                        "question": q["question"],
                        "options": [str(o) for o in q["options"]],
                        "correct_index": q["correct_index"],
                        "explanation": str(q.get("explanation", "")),
                    })
            if valid:
                return valid
    except Exception as e:
        print(f"Gemini quiz fallback used: {e}")

    return _fallback_quiz(topic, video_title)
