from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey, Enum as SQLEnum, Integer, BigInteger, Text, Float
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import uuid
from datetime import datetime
import enum
from ..core.database import Base

class UserRole(str, enum.Enum):
    STUDENT = "STUDENT"
    ADMIN = "ADMIN"

class NoteStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"

class SubscriptionPlan(str, enum.Enum):
    MONTHLY = "MONTHLY"
    SEMESTER = "SEMESTER"
    YEARLY = "YEARLY"

class SubscriptionStatus(str, enum.Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"

class User(Base):
    __tablename__ = "users"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, default=UserRole.STUDENT)
    is_premium = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    # Profile Fields
    full_name = Column(String, nullable=True)
    mobile_number = Column(String, nullable=True)
    semester = Column(Integer, nullable=True)
    cgpa = Column(Float, nullable=True)
    sgpa = Column(Float, nullable=True)
    target_cgpa = Column(Float, nullable=True)
    study_hours = Column(Float, default=0.0)
    
    notes = relationship("Note", back_populates="uploader")
    subscriptions = relationship("Subscription", back_populates="user")
    downloads = relationship("Download", back_populates="user")



class NoteCategory(str, enum.Enum):
    NOTE = "NOTE"
    SESSIONAL_PAPER = "SESSIONAL_PAPER"
    UNIVERSITY_PAPER = "UNIVERSITY_PAPER"

class Note(Base):
    __tablename__ = "notes"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String, nullable=False)
    file_url = Column(String, nullable=False)
    uploaded_by = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    status = Column(String, default=NoteStatus.PENDING)
    
    university = Column(String, default="AKTU")
    branch = Column(String, nullable=False)
    semester = Column(Integer, nullable=False)
    subject = Column(String, nullable=False)
    is_premium = Column(Boolean, default=False)
    category = Column(String, default=NoteCategory.NOTE)
    year = Column(Integer, nullable=True)
    vote_count = Column(Integer, default=0)
    rating = Column(Float, default=0.0) # Average rating
    rating_count = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    uploader = relationship("User", back_populates="notes")
    votes = relationship("Vote", back_populates="note", cascade="all, delete-orphan")
    reviews = relationship("Review", back_populates="note", cascade="all, delete-orphan")
    downloads = relationship("Download", back_populates="note", cascade="all, delete-orphan")

class Download(Base):
    __tablename__ = "downloads"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    note_id = Column(UUID(as_uuid=True), ForeignKey("notes.id"))
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User", back_populates="downloads")
    note = relationship("Note", back_populates="downloads")

class Vote(Base):
    __tablename__ = "votes"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    note_id = Column(UUID(as_uuid=True), ForeignKey("notes.id"))
    vote_type = Column(Integer) # 1 for upvote, -1 for downvote
    created_at = Column(DateTime, default=datetime.utcnow)
    
    user = relationship("User")
    note = relationship("Note", back_populates="votes")

class Review(Base):
    __tablename__ = "reviews"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    note_id = Column(UUID(as_uuid=True), ForeignKey("notes.id"))
    rating = Column(Integer) # 1-5
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    user = relationship("User")
    note = relationship("Note", back_populates="reviews")

class Subscription(Base):
    __tablename__ = "subscriptions"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    plan_type = Column(String, nullable=False)
    start_date = Column(DateTime, default=datetime.utcnow)
    end_date = Column(DateTime, nullable=False)
    payment_id = Column(String, nullable=True)
    is_active = Column(Boolean, default=True)
    
    user = relationship("User", back_populates="subscriptions")

class Circular(Base):
    __tablename__ = "circulars"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String, nullable=False)
    message = Column(Text, nullable=True)
    link = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class SystemSetting(Base):
    __tablename__ = "system_settings"

    key = Column(String, primary_key=True, index=True)
    value = Column(String, nullable=False)
    description = Column(String, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ManualSubscriptionRequest(Base):
    __tablename__ = "manual_subscriptions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id"))
    name = Column(String, nullable=False)
    mobile_number = Column(String, nullable=False)
    email = Column(String, nullable=False)
    transaction_id = Column(String, nullable=False)
    screenshot_url = Column(String, nullable=False)
    plan_type = Column(String, nullable=False)
    status = Column(String, default=SubscriptionStatus.PENDING)
    created_at = Column(DateTime, default=datetime.utcnow)
    
    user = relationship("User")

class PlacementMaterial(Base):
    __tablename__ = "placement_materials"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String, nullable=False)
    company = Column(String, nullable=False)
    category = Column(String, nullable=False)
    type = Column(String, nullable=False, default="Coding Sheet")
    created_at = Column(DateTime, default=datetime.utcnow)
    
    questions = relationship("PlacementQuestion", back_populates="material", cascade="all, delete-orphan")

class PlacementQuestion(Base):
    __tablename__ = "placement_questions"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    material_id = Column(UUID(as_uuid=True), ForeignKey("placement_materials.id", ondelete="CASCADE"))
    title = Column(String, nullable=False)
    link = Column(String, nullable=False)  # Link to LC, GFG, etc.
    created_at = Column(DateTime, default=datetime.utcnow)
    
    material = relationship("PlacementMaterial", back_populates="questions")

class PlacementProgress(Base):
    __tablename__ = "placement_progress"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"))
    question_id = Column(UUID(as_uuid=True), ForeignKey("placement_questions.id", ondelete="CASCADE"))
    completed_at = Column(DateTime, default=datetime.utcnow)
    
    user = relationship("User")
    question = relationship("PlacementQuestion")

class MockTestSubmission(Base):
    __tablename__ = "mock_test_submissions"
    
    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    student_name = Column(String, nullable=False)
    student_email = Column(String, nullable=True)
    college = Column(String, nullable=True, default="ABES Engineering College")
    test_id = Column(String, nullable=False, index=True)
    test_title = Column(String, nullable=False)
    score = Column(Integer, nullable=False)
    total_marks = Column(Integer, default=40)
    percentage = Column(Float, nullable=False)
    time_taken_seconds = Column(Integer, nullable=False)
    ai_score = Column(Integer, default=0)
    tech_score = Column(Integer, default=0)
    submitted_at = Column(DateTime, default=datetime.utcnow, index=True)
    
    user = relationship("User")


class LearningRoadmap(Base):
    __tablename__ = "learning_roadmaps"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    topic = Column(String, nullable=False)
    playlist_id = Column(String, nullable=False)
    playlist_title = Column(String, nullable=False)
    channel_name = Column(String, nullable=True)
    thumbnail_url = Column(String, nullable=True)
    total_views = Column(BigInteger, default=0)
    total_likes = Column(BigInteger, default=0)
    video_count = Column(Integer, default=0)
    roadmap_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    user = relationship("User")
    videos = relationship("RoadmapVideoProgress", back_populates="roadmap", cascade="all, delete-orphan", order_by="RoadmapVideoProgress.position")


class RoadmapVideoProgress(Base):
    __tablename__ = "roadmap_video_progress"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    roadmap_id = Column(UUID(as_uuid=True), ForeignKey("learning_roadmaps.id", ondelete="CASCADE"), nullable=False, index=True)
    video_id = Column(String, nullable=False)
    video_title = Column(String, nullable=False)
    duration = Column(String, nullable=True)
    thumbnail_url = Column(String, nullable=True)
    position = Column(Integer, nullable=False, default=0)
    is_completed = Column(Boolean, default=False)
    quiz_json = Column(Text, nullable=True)
    quiz_score = Column(Integer, nullable=True)
    quiz_total = Column(Integer, nullable=True)
    completed_at = Column(DateTime, nullable=True)

    roadmap = relationship("LearningRoadmap", back_populates="videos")


