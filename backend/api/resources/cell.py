from flask_restful import Resource
from flask import request, jsonify
from ..auth.auth import authenticate_apikey_or_jwt
from ..schemas.cell_schema import CellSchema

# from ..conn import engine
from ..models.cell import Cell as CellModel, Tag as TagModel
from ..schemas.add_cell_schema import AddCellSchema

cells_schema = CellSchema(many=True)
add_cell_schema = AddCellSchema()

# pt 2: use flask restful to add a decorator for the get endpoint


class Cell(Resource):
    method_decorators = {
        "get": [authenticate_apikey_or_jwt],
        "post": [authenticate_apikey_or_jwt],
        "put": [authenticate_apikey_or_jwt],
        "delete": [authenticate_apikey_or_jwt],
    }

    def get(self, user):
        json_data = request.args
        userCells = json_data.get("user")
        tag_ids = json_data.get("tags")  # Comma-separated tag IDs: "1,2,3"
        category = json_data.get("category")  # Filter by tag category
        name = json_data.get("name")  # Search by name substring

        # Base query
        if name:
            cells = CellModel.search_by_name(name)
        elif userCells:
            cells = CellModel.get_cells_by_user_id(user.id)
        else:
            cells = CellModel.get_all()

        # Apply tag filtering if specified
        if tag_ids:
            try:
                tag_id_list = [int(id.strip()) for id in tag_ids.split(",")]
                # Filter cells that have ANY of the specified tags
                cells = [
                    cell
                    for cell in cells
                    if any(tag.id in tag_id_list for tag in cell.tags)
                ]
            except ValueError:
                return {"message": "Invalid tag IDs format"}, 400

        # Apply category filtering if specified
        if category:
            cells = [
                cell
                for cell in cells
                if any(tag.category == category for tag in cell.tags)
            ]

        return cells_schema.dump(cells)

    def post(self, user):
        json_data = request.json
        cell_data = add_cell_schema.load(json_data)
        cell_name = cell_data["name"]
        location = cell_data["location"]
        lat = cell_data["latitude"]
        long = cell_data["longitude"]
        tag_ids = cell_data.get("tag_ids", [])
        metadata = (
            cell_data.get("metadata")
            or json_data.get("metadata")
            or json_data.get("cell_metadata")
            or {}
        )

        # The owner is always the authenticated user. A userEmail in the request
        # body is ignored so cells cannot be created on behalf of someone else.
        if cell_data["archive"] is None:
            archive = False
        else:
            archive = cell_data["archive"]

        if CellModel.find_by_name(cell_name):
            return {"message": "Duplicate cell name"}, 400

        try:
            new_cell = CellModel.add_cell_for_user(
                cell_name, location, lat, long, archive, user, metadata=metadata
            )

            if new_cell and tag_ids:
                # Assign tags to the new cell
                tags = []
                for tag_id in tag_ids:
                    tag = TagModel.get(tag_id)
                    if tag:
                        tags.append(tag)
                    else:
                        return {"message": f"Tag with ID {tag_id} not found"}, 404

                new_cell.tags = tags
                new_cell.save()

            if new_cell:
                return {
                    "message": "Successfully added cell",
                    "id": new_cell.id,
                    "name": new_cell.name,
                }
            return {"message": "Error adding cell"}, 400
        except Exception as e:
            return {"message": "Error adding cell", "error": str(e)}, 500

    def put(self, _user, cellId):
        json_data = request.json
        cell = CellModel.get(cellId)

        if not cell:
            return jsonify({"message": "Cell not found"}), 404

        try:
            # Update basic cell fields
            if "name" in json_data:
                name = json_data["name"]
                if not isinstance(name, str):
                    return {"message": "name must be a string"}, 400
                existing = CellModel.find_by_name(name)
                if existing and existing.id != cell.id:
                    return {"message": "Duplicate cell name"}, 400
                cell.name = name
            if "location" in json_data:
                cell.location = json_data.get("location")
            if "lat" in json_data:
                cell.latitude = json_data.get("lat")
            if "long" in json_data:
                cell.longitude = json_data.get("long")
            if "archive" in json_data:
                cell.archive = json_data.get("archive")
            if "metadata" in json_data:
                metadata = json_data.get("metadata")
                if not isinstance(metadata, dict):
                    return {"message": "metadata must be a JSON object"}, 400
                cell.cell_metadata = metadata
            elif "cell_metadata" in json_data:
                cell_metadata = json_data.get("cell_metadata")
                if not isinstance(cell_metadata, dict):
                    return {"message": "cell_metadata must be a JSON object"}, 400
                cell.cell_metadata = cell_metadata

            # Handle tag assignment
            if "tag_ids" in json_data:
                tag_ids = json_data.get("tag_ids", [])
                if isinstance(tag_ids, list):
                    # Get tags by IDs
                    tags = []
                    for tag_id in tag_ids:
                        tag = TagModel.get(tag_id)
                        if tag:
                            tags.append(tag)
                        else:
                            return {"message": f"Tag with ID {tag_id} not found"}, 404

                    # Replace current tags with new ones
                    cell.tags = tags
                else:
                    return {"message": "tag_ids must be a list"}, 400

            cell.save()
            return {"message": "Successfully updated cell"}
        except Exception as e:
            return {"message": "Error updating cell", "error": str(e)}, 500

    def delete(self, _user, cellId):
        cell = CellModel.get(cellId)
        if not cell:
            return jsonify({"message": "Cell not found"}), 404
        cell.delete()

        return {"message": "Cell deleted successfully"}
