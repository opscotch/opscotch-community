doc
    .description("Builds a minimal Elasticsearch cluster info payload for GET /")
    .dataSchema({
        type: "object",
        required: ["es"],
        properties: {
            es: {
                type: "object",
                required: ["clusterName", "nodeName", "version", "clusterUuid"],
                properties: {
                    clusterName: { type: "string" },
                    nodeName: { type: "string" },
                    version: { type: "string" },
                    clusterUuid: { type: "string" }
                }
            }
        }
    })
    .outSchema({
        type: "object",
        required: ["name", "cluster_name", "version", "tagline"],
        properties: {
            name: { type: "string" },
            cluster_name: { type: "string" },
            cluster_uuid: { type: "string" },
            version: { type: "object" },
            tagline: { type: "string" }
        }
    })
    .run(() => {
        var es = JSON.parse(context.getData()).es;

        context.setProperty("status_code", "200");
        context.setProperty("content_type", "application/json");
        context.setHeader("content-type", "application/json");
        context.setBody(JSON.stringify({
            name: es.nodeName,
            cluster_name: es.clusterName,
            cluster_uuid: es.clusterUuid,
            version: {
                number: es.version,
                build_flavor: "default",
                build_type: "tar",
                build_hash: "opscotch",
                build_date: "2024-01-01T00:00:00.000Z",
                build_snapshot: false,
                lucene_version: "9.8.0",
                minimum_wire_compatibility_version: "7.17.0",
                minimum_index_compatibility_version: "7.0.0"
            },
            tagline: "You Know, for Search"
        }));
    });
