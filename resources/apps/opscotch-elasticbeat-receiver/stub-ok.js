doc
    .description("Returns minimal Elasticsearch-compatible stub responses for Beats setup and probe endpoints")
    .inSchema({
        type: "object",
        required: ["method", "path"],
        properties: {
            method: { type: "string" },
            path: { type: "string" }
        }
    })
    .run(() => {
        var request = JSON.parse(context.getBody());
        var method = String(request.method).toUpperCase();
        var path = String(request.path);
        var statusCode = 200;
        var payload = {};

        function isPrefix(prefix) {
            return path === prefix || path.indexOf(prefix + "/") === 0 || path.indexOf(prefix + "?") === 0;
        }

        if (path === "/_cluster/health" || isPrefix("/_cluster/health")) {
            payload = {
                cluster_name: "opscotch-beats",
                status: "green",
                timed_out: false,
                number_of_nodes: 1,
                number_of_data_nodes: 1,
                active_primary_shards: 0,
                active_shards: 0,
                relocating_shards: 0,
                initializing_shards: 0,
                unassigned_shards: 0,
                delayed_unassigned_shards: 0,
                number_of_pending_tasks: 0,
                number_of_in_flight_fetch: 0,
                task_max_waiting_in_queue_millis: 0,
                active_shards_percent_as_number: 100.0
            };
        } else if (path === "/_license" || isPrefix("/_license")) {
            payload = {
                license: {
                    status: "active",
                    uid: "opscotch-elasticbeat-receiver",
                    type: "basic",
                    issue_date_in_millis: 0,
                    expiry_date_in_millis: 4102444800000,
                    max_nodes: 1000,
                    issued_to: "opscotch",
                    issuer: "opscotch",
                    start_date_in_millis: 0
                }
            };
        } else if (path === "/_xpack" || isPrefix("/_xpack")) {
            payload = {
                build: {},
                license: {
                    uid: "opscotch-elasticbeat-receiver",
                    type: "basic",
                    mode: "basic",
                    status: "active"
                },
                features: {},
                tagline: "You know, for X"
            };
        } else if (isPrefix("/_index_template") || isPrefix("/_template") || isPrefix("/_component_template") || isPrefix("/_ilm") || isPrefix("/_ingest") || isPrefix("/_data_stream")) {
            if (method === "GET" || method === "HEAD") {
                payload = {};
            } else {
                payload = { acknowledged: true };
            }
        } else if (method === "HEAD") {
            payload = null;
        } else if (method === "PUT" || method === "POST" || method === "DELETE") {
            payload = { acknowledged: true };
        } else {
            payload = {};
        }

        context.setProperty("status_code", String(statusCode));
        context.removeHeader("content-type");
        if (payload == null) {
            context.setProperty("content_type", "");
            context.setBody("");
        } else {
            context.setProperty("content_type", "application/json");
            context.setHeader("content-type", "application/json");
            context.setBody(JSON.stringify(payload));
        }
    });
