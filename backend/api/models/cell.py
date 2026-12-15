from sqlalchemy.dialects.postgresql import JSONB
from ..models import db

""""This is the reference; we stole this from commenter
https://stackoverflow.com/questions/5756559/how-to-build-many-to-many-relations-using-sqlalchemy-a-good-example"""


class Cell_User(db.Model):
    __tablename__ = "cell_user"
    cell_id = db.Column(db.Integer, db.ForeignKey("cell.id"), primary_key=True)
    user_id = db.Column(db.Uuid(), db.ForeignKey("user.id"), primary_key=True)


class Cell_Tag(db.Model):
    __tablename__ = "cell_tag"
    cell_id = db.Column(db.Integer, db.ForeignKey("cell.id"), primary_key=True)
    tag_id = db.Column(db.Integer, db.ForeignKey("tag.id"), primary_key=True)


class Cell(db.Model):
    __tablename__ = "cell"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.Text(), nullable=False, unique=True)
    location = db.Column(db.Text())
    latitude = db.Column(db.Float())
    longitude = db.Column(db.Float())
    archive = db.Column(db.Boolean(), default=False, nullable=False)
    user_id = db.Column(db.Uuid(), db.ForeignKey("user.id"))
    cell_metadata = db.Column("metadata", JSONB, default=dict)
    users = db.relationship(
        "User", secondary=Cell_User.__table__, back_populates="cells"
    )

    tags = db.relationship("Tag", secondary=Cell_Tag.__table__, back_populates="cells")

    def __init__(
        self,
        name="",
        location="",
        latitude=37.000786081466266,
        longitude=-122.0631536846593,
        archive=False,
        user_id=None,
        cell_metadata=None,
        metadata=None,
    ):
        self.name = name
        self.location = location
        self.latitude = latitude
        self.longitude = longitude
        self.archive = archive
        self.user_id = user_id
        meta = metadata if metadata is not None else cell_metadata
        self.cell_metadata = meta if meta is not None else {}

    def __repr__(self):
        return repr(self.name)

    @staticmethod
    def add_cell_for_user(
        name,
        location,
        latitude,
        longitude,
        archive,
        user,
        metadata=None,
        cell_metadata=None,
    ):
        """Create a cell owned by an already resolved user

        Args:
            user: User model instance that owns the cell. It is used directly
                instead of being looked up again by email.
        """
        meta = metadata if metadata is not None else cell_metadata
        new_cell = Cell(
            name=name,
            location=location,
            latitude=latitude,
            longitude=longitude,
            user_id=user.id,
            archive=archive,
            cell_metadata=meta if meta is not None else {},
        )
        new_cell.save()

        # Automatically add creator to the cell_user relationship for access
        new_cell.users.append(user)
        new_cell.save()

        return new_cell

    @staticmethod
    def add_cell_by_user_email(
        name,
        location,
        latitude,
        longitude,
        archive,
        userEmail,
        metadata=None,
        cell_metadata=None,
    ):
        from .user import User

        creator = User.get_user_by_email(userEmail)
        return Cell.add_cell_for_user(
            name,
            location,
            latitude,
            longitude,
            archive,
            creator,
            metadata=metadata,
            cell_metadata=cell_metadata,
        )

    @staticmethod
    def get(id):
        return Cell.query.filter_by(id=id).first()

    @staticmethod
    def find_by_name(name):
        return Cell.query.filter_by(name=name).first()

    @staticmethod
    def search_by_name(pattern):
        return Cell.query.filter(Cell.name.ilike(f"%{pattern}%")).all()

    @staticmethod
    def get_cells_by_user_id(id):
        """Get cells that a user has access to via the cell_user relationship"""
        from .user import User

        user = User.get(id)
        if not user:
            return []
        # Return cells from the many-to-many relationship
        return user.cells

    @staticmethod
    def get_cells_created_by_user(id):
        """Get cells created by a specific user"""
        return Cell.query.filter_by(user_id=id).all()

    @staticmethod
    def get_all():
        return Cell.query.all()

    def save(self):
        db.session.add(self)
        db.session.commit()

    def delete(self):
        db.session.delete(self)
        db.session.commit()


class Tag(db.Model):
    __tablename__ = "tag"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.Text(), nullable=False, unique=True)
    description = db.Column(db.Text())
    created_at = db.Column(db.DateTime, default=db.func.now())
    created_by = db.Column(db.Uuid(), db.ForeignKey("user.id"))

    cells = db.relationship("Cell", secondary=Cell_Tag.__table__, back_populates="tags")
    creator = db.relationship("User", backref="created_tags")

    def __init__(self, name, description=None, created_by=None):
        self.name = name
        self.description = description
        self.created_by = created_by

    def __repr__(self):
        return repr(self.name)

    @staticmethod
    def get_or_create(name, created_by=None):
        tag = Tag.query.filter_by(name=name).first()
        if not tag:
            tag = Tag(name=name, created_by=created_by)
            tag.save()
        return tag

    @staticmethod
    def search_by_name(pattern):
        return Tag.query.filter(Tag.name.ilike(f"%{pattern}%")).all()

    @staticmethod
    def get_all():
        return Tag.query.all()

    @staticmethod
    def get(id):
        return Tag.query.filter_by(id=id).first()

    def get_cell_count(self):
        return len(self.cells)

    def save(self):
        db.session.add(self)
        db.session.commit()

    def delete(self):
        db.session.delete(self)
        db.session.commit()
