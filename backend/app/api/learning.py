import json
from datetime import datetime
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.future import select
from sqlalchemy.orm import selectinload

from ..core.database import get_db
from ..models.models import LearningRoadmap, RoadmapVideoProgress, User
from ..services.learning_service import (
    fetch_playlist_details,
    generate_roadmap_milestones,
    generate_video_quiz,
    search_youtube_playlists,
)
from .deps import get_current_user_optional

router = APIRouter()


class CreateRoadmapRequest(BaseModel):
    topic: str
    playlist_id: str
    playlist_title: str
    channel_name: Optional[str] = None
    thumbnail_url: Optional[str] = None
    total_views: Optional[int] = 0
    total_likes: Optional[int] = 0


class QuizSubmitRequest(BaseModel):
    answers: List[int]


def _serialize_roadmap(roadmap: LearningRoadmap, include_videos: bool = True) -> dict:
    videos = roadmap.videos or []
    completed_count = sum(1 for v in videos if v.is_completed)
    total_count = len(videos) or roadmap.video_count or 0
    progress_pct = round((completed_count / total_count) * 100) if total_count > 0 else 0

    scored = [v for v in videos if v.quiz_score is not None and v.quiz_total]
    avg_quiz_pct = (
        round(sum((v.quiz_score / v.quiz_total) * 100 for v in scored) / len(scored))
        if scored
        else None
    )

    milestones = []
    if roadmap.roadmap_json:
        try:
            milestones = json.loads(roadmap.roadmap_json)
        except Exception:
            milestones = []

    data = {
        "id": str(roadmap.id),
        "topic": roadmap.topic,
        "playlist_id": roadmap.playlist_id,
        "playlist_title": roadmap.playlist_title,
        "channel_name": roadmap.channel_name,
        "thumbnail_url": roadmap.thumbnail_url,
        "total_views": roadmap.total_views or 0,
        "total_likes": roadmap.total_likes or 0,
        "video_count": total_count,
        "completed_count": completed_count,
        "progress_pct": progress_pct,
        "avg_quiz_pct": avg_quiz_pct,
        "milestones": milestones,
        "created_at": roadmap.created_at.isoformat() if roadmap.created_at else None,
    }

    if include_videos:
        data["videos"] = [
            {
                "id": str(v.id),
                "video_id": v.video_id,
                "video_title": v.video_title,
                "duration": v.duration,
                "thumbnail_url": v.thumbnail_url,
                "position": v.position,
                "is_completed": v.is_completed,
                "quiz_score": v.quiz_score,
                "quiz_total": v.quiz_total,
                "completed_at": v.completed_at.isoformat() if v.completed_at else None,
            }
            for v in sorted(videos, key=lambda item: item.position)
        ]

    return data


@router.get("/search")
async def search_playlists(q: str = Query(..., min_length=1)):
    results = await search_youtube_playlists(q, limit=8)
    return {"query": q, "playlists": results}


@router.post("/roadmaps")
async def create_roadmap(
    payload: CreateRoadmapRequest,
    db: AsyncSession = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
):
    details = await fetch_playlist_details(payload.playlist_id)
    videos = details.get("videos", [])
    if not videos:
        raise HTTPException(status_code=404, detail="Could not load videos from this YouTube playlist.")

    playlist_title = payload.playlist_title or details.get("title") or payload.topic
    channel_name = payload.channel_name or details.get("channel_name") or "YouTube"
    total_views = max(payload.total_views or 0, details.get("total_views", 0))
    total_likes = max(payload.total_likes or 0, details.get("total_likes", 0))

    milestones = await generate_roadmap_milestones(payload.topic, playlist_title, videos)

    roadmap = LearningRoadmap(
        user_id=user.id if user else None,
        topic=payload.topic,
        playlist_id=payload.playlist_id,
        playlist_title=playlist_title,
        channel_name=channel_name,
        thumbnail_url=payload.thumbnail_url or (videos[0]["thumbnail_url"] if videos else None),
        total_views=total_views,
        total_likes=total_likes,
        video_count=len(videos),
        roadmap_json=json.dumps(milestones),
    )
    db.add(roadmap)
    await db.flush()

    for v in videos:
        db.add(
            RoadmapVideoProgress(
                roadmap_id=roadmap.id,
                video_id=v["video_id"],
                video_title=v["video_title"],
                duration=v.get("duration"),
                thumbnail_url=v.get("thumbnail_url"),
                position=v["position"],
                is_completed=False,
            )
        )

    await db.commit()

    res = await db.execute(
        select(LearningRoadmap)
        .options(selectinload(LearningRoadmap.videos))
        .filter(LearningRoadmap.id == roadmap.id)
    )
    saved = res.scalars().first()
    return _serialize_roadmap(saved, include_videos=True)


@router.get("/roadmaps")
async def list_roadmaps(
    ids: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
):
    query = select(LearningRoadmap).options(selectinload(LearningRoadmap.videos)).order_by(LearningRoadmap.created_at.desc())

    if user:
        query = query.filter(LearningRoadmap.user_id == user.id)
    elif ids:
        uuid_list = []
        for raw_id in ids.split(","):
            raw_id = raw_id.strip()
            if raw_id:
                try:
                    uuid_list.append(UUID(raw_id))
                except ValueError:
                    pass
        if not uuid_list:
            return []
        query = query.filter(LearningRoadmap.id.in_(uuid_list))
    else:
        return []

    res = await db.execute(query)
    roadmaps = res.scalars().all()
    return [_serialize_roadmap(r, include_videos=False) for r in roadmaps]


@router.get("/roadmaps/{roadmap_id}")
async def get_roadmap(
    roadmap_id: UUID,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(LearningRoadmap)
        .options(selectinload(LearningRoadmap.videos))
        .filter(LearningRoadmap.id == roadmap_id)
    )
    roadmap = res.scalars().first()
    if not roadmap:
        raise HTTPException(status_code=404, detail="Roadmap not found")
    return _serialize_roadmap(roadmap, include_videos=True)


@router.delete("/roadmaps/{roadmap_id}")
async def delete_roadmap(
    roadmap_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: Optional[User] = Depends(get_current_user_optional),
):
    res = await db.execute(select(LearningRoadmap).filter(LearningRoadmap.id == roadmap_id))
    roadmap = res.scalars().first()
    if not roadmap:
        raise HTTPException(status_code=404, detail="Roadmap not found")

    if roadmap.user_id is not None:
        if not user or (roadmap.user_id != user.id and getattr(user, "role", None) != "ADMIN"):
            raise HTTPException(status_code=403, detail="Not authorized to delete this roadmap")

    await db.delete(roadmap)
    await db.commit()
    return {"deleted": True, "id": str(roadmap_id)}


@router.post("/roadmaps/{roadmap_id}/videos/{video_id}/toggle")
async def toggle_video_progress(
    roadmap_id: UUID,
    video_id: str,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoadmapVideoProgress).filter(
            RoadmapVideoProgress.roadmap_id == roadmap_id,
            RoadmapVideoProgress.video_id == video_id,
        )
    )
    vp = res.scalars().first()
    if not vp:
        raise HTTPException(status_code=404, detail="Video not found in roadmap")

    vp.is_completed = not vp.is_completed
    vp.completed_at = datetime.utcnow() if vp.is_completed else None
    await db.commit()
    await db.refresh(vp)

    return {
        "video_id": vp.video_id,
        "is_completed": vp.is_completed,
        "completed_at": vp.completed_at.isoformat() if vp.completed_at else None,
    }


@router.get("/roadmaps/{roadmap_id}/videos/{video_id}/quiz")
async def get_video_quiz(
    roadmap_id: UUID,
    video_id: str,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoadmapVideoProgress)
        .options(selectinload(RoadmapVideoProgress.roadmap))
        .filter(
            RoadmapVideoProgress.roadmap_id == roadmap_id,
            RoadmapVideoProgress.video_id == video_id,
        )
    )
    vp = res.scalars().first()
    if not vp:
        raise HTTPException(status_code=404, detail="Video not found in roadmap")

    questions = None
    if vp.quiz_json:
        try:
            questions = json.loads(vp.quiz_json)
        except Exception:
            questions = None

    if not questions:
        topic = vp.roadmap.topic if vp.roadmap else "Study"
        questions = await generate_video_quiz(topic, vp.video_title)
        vp.quiz_json = json.dumps(questions)
        await db.commit()

    # Return questions without leaking correct_index before submission
    safe_questions = [
        {"question": q["question"], "options": q["options"]}
        for q in questions
    ]
    return {
        "video_id": vp.video_id,
        "video_title": vp.video_title,
        "questions": safe_questions,
        "previous_score": vp.quiz_score,
        "previous_total": vp.quiz_total,
    }


@router.post("/roadmaps/{roadmap_id}/videos/{video_id}/quiz/submit")
async def submit_video_quiz(
    roadmap_id: UUID,
    video_id: str,
    payload: QuizSubmitRequest,
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoadmapVideoProgress).filter(
            RoadmapVideoProgress.roadmap_id == roadmap_id,
            RoadmapVideoProgress.video_id == video_id,
        )
    )
    vp = res.scalars().first()
    if not vp or not vp.quiz_json:
        raise HTTPException(status_code=404, detail="Quiz not found for this video")

    questions = json.loads(vp.quiz_json)
    total = len(questions)
    score = 0
    results = []

    for idx, q in enumerate(questions):
        selected = payload.answers[idx] if idx < len(payload.answers) else -1
        is_correct = selected == q["correct_index"]
        if is_correct:
            score += 1
        results.append({
            "question": q["question"],
            "selected_index": selected,
            "correct_index": q["correct_index"],
            "is_correct": is_correct,
            "explanation": q.get("explanation", ""),
        })

    vp.quiz_score = score
    vp.quiz_total = total
    passed = total > 0 and (score / total) >= 0.5
    if passed and not vp.is_completed:
        vp.is_completed = True
        vp.completed_at = datetime.utcnow()

    await db.commit()

    return {
        "video_id": vp.video_id,
        "score": score,
        "total": total,
        "passed": passed,
        "is_completed": vp.is_completed,
        "results": results,
    }
