"""Flask REST API for Gymnasyum Pulse customer management and live ML scoring."""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request

from db import (
    DEFAULT_DB_PATH,
    delete_customer_record,
    fetch_dataset_payload,
    get_customer,
    init_db,
    insert_customer,
    list_coaches,
    next_customer_id,
    update_customer_record,
    upsert_follow_up,
)
from scoring_service import (
    ValidationError,
    load_model_artifact,
    normalize_customer_payload,
    score_customer,
)


def create_app(db_path: Path | None = None, *, seed_if_empty: bool = True) -> Flask:
    app = Flask(__name__)
    resolved_db = Path(db_path) if db_path is not None else Path(
        os.environ.get("GYMNASYUM_DB_PATH", str(DEFAULT_DB_PATH))
    )
    cors_origin = os.environ.get("CORS_ORIGIN", "*")

    init_db(resolved_db, seed_if_empty=seed_if_empty)

    @app.after_request
    def add_cors_headers(response):
        response.headers["Access-Control-Allow-Origin"] = cors_origin
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        return response

    @app.route("/api/<path:_subpath>", methods=["OPTIONS"])
    def cors_preflight(_subpath: str):
        return ("", 204)

    @app.errorhandler(ValidationError)
    def handle_validation_error(err: ValidationError):
        body: dict[str, Any] = {"error": err.message}
        if err.field:
            body["field"] = err.field
        return jsonify(body), 400

    @app.get("/api/health")
    def health():
        artifact = load_model_artifact()
        payload = fetch_dataset_payload(resolved_db)
        return jsonify({
            "status": "ok",
            "modelName": artifact.get("model_name", "Random Forest"),
            "totalCustomers": payload["meta"]["totalCustomers"],
            "dbPath": str(resolved_db),
        })

    @app.get("/api/dataset")
    def get_dataset():
        return jsonify(fetch_dataset_payload(resolved_db))

    @app.get("/api/customers/next-id")
    def get_next_customer_meta():
        return jsonify({
            "nextId": next_customer_id(resolved_db),
            "coaches": list_coaches(resolved_db),
        })

    @app.post("/api/customers/preview-score")
    def preview_score():
        raw = request.get_json(silent=True)
        normalized = normalize_customer_payload(raw, require_id=False)
        scored = score_customer(normalized)
        return jsonify({
            "probability": scored["probability"],
            "risk": scored["risk"],
            "ruleScore": scored["ruleScore"],
            "signals": scored["signals"],
            "derived": {
                "attendanceRate": scored["attendanceRate"],
                "visitFrequency": scored["visitFrequency"],
                "attendanceTrend": scored["attendanceTrend"],
                "rescheduleRate": scored["rescheduleRate"],
                "inboundContactCount": scored["inboundContactCount"],
                "outboundContactCount": scored["outboundContactCount"],
                "followUpCount": scored["followUpCount"],
                "resolvedCount": scored["resolvedCount"],
            },
        })

    @app.post("/api/customers")
    def create_customer():
        raw = request.get_json(silent=True)
        normalized = normalize_customer_payload(raw, require_id=False)
        if not normalized["id"]:
            normalized["id"] = next_customer_id(resolved_db)
        scored = score_customer(normalized)
        try:
            created = insert_customer(scored, source="manual", db_path=resolved_db)
        except sqlite3.IntegrityError:
            return jsonify({
                "error": f"Customer ID '{scored['id']}' already exists.",
                "field": "id",
            }), 409
        return jsonify({"customer": created}), 201

    @app.put("/api/customers/<customer_id>")
    def update_customer(customer_id: str):
        existing = get_customer(customer_id, resolved_db)
        if existing is None:
            return jsonify({"error": f"Customer '{customer_id}' not found."}), 404
        raw = request.get_json(silent=True)
        if not isinstance(raw, dict):
            raise ValidationError("Request body must be a JSON object.")
        merged_payload = {**raw, "id": customer_id}
        normalized = normalize_customer_payload(merged_payload, require_id=True)
        scored = score_customer(normalized)
        updated = update_customer_record(customer_id, scored, db_path=resolved_db)
        return jsonify({"customer": updated}), 200

    @app.delete("/api/customers/<customer_id>")
    def delete_customer(customer_id: str):
        deleted = delete_customer_record(customer_id, db_path=resolved_db)
        if not deleted:
            return jsonify({"error": f"Customer '{customer_id}' not found."}), 404
        return jsonify({"deleted": customer_id}), 200

    @app.put("/api/follow-ups/<customer_id>")
    def save_follow_up(customer_id: str):
        raw = request.get_json(silent=True)
        if not isinstance(raw, dict):
            raise ValidationError("Request body must be a JSON object.")
        draft = raw.get("draft") if "draft" in raw else None
        reviewed = raw.get("reviewed") if "reviewed" in raw else None
        if draft is not None and not isinstance(draft, str):
            raise ValidationError("draft must be a string.", field="draft")
        if reviewed is not None and not isinstance(reviewed, bool):
            raise ValidationError("reviewed must be a boolean.", field="reviewed")
        saved = upsert_follow_up(customer_id, draft=draft, reviewed=reviewed, db_path=resolved_db)
        if saved is None:
            return jsonify({"error": f"Customer '{customer_id}' not found."}), 404
        return jsonify(saved), 200

    return app


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    application = create_app()
    application.run(host="127.0.0.1", port=port, debug=False)
