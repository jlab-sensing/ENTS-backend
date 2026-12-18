from ..schemas import ma


class AddCellSchema(ma.SQLAlchemySchema):
    """validates cell data"""

    name = ma.String()
    location = ma.String()
    longitude = ma.Float()
    latitude = ma.Float()
    # Deprecated: accepted so older clients do not fail validation, but ignored.
    # The owner is the authenticated user.
    userEmail = ma.Email(load_only=True, allow_none=True)
    archive = ma.Boolean(dump_default=False)
    tag_ids = ma.List(ma.Integer(), dump_default=[])
    metadata = ma.Dict(dump_default={})
    cell_metadata = ma.Dict(dump_default={})
