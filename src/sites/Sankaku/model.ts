/**
 * Sankaku source model for the current Sankaku Complex API.
 *
 * Both sites are served by the same JSON API, but on different hosts:
 * - chan.sankakucomplex.com -> https://sankakuapi.com
 * - idol.sankakucomplex.com -> https://i.sankakuapi.com
 *
 * Useful endpoints:
 * - Search:  GET /v2/posts?lang=en&page={page}&limit={limit}&tags={tags}
 * - Details: GET /posts/{id}
 * - Tags:    GET /tags?lang=en&limit={limit}&page={page}&order={order}
 *
 * Post IDs are alphanumeric, so they are also stored in `identity`.
 * The C++ side stores numeric IDs only, and passes `identity` back to the details URL.
 */

function buildSearch(search: string): string {
    // Replace "ratio:4:3" meta by "4:3_aspect_ratio" tag
    return search.replace(/(^| )ratio:(\d+:\d+)($| )/g, "$1$2_aspect_ratio$3");
}

/**
 * Resolve the current Sankaku API host from the site's base URL.
 */
function getApiUrl(baseUrl: string): string {
    return baseUrl.indexOf("idol") !== -1 ? "https://i.sankakuapi.com" : "https://sankakuapi.com";
}

/**
 * Parse the `tags` array of a post, or the array returned by the tag search endpoint.
 *
 * Recent responses have both `tagName` (machine name) and `name` (display name).
 * Older cached responses only have `name`.
 */
function parseTags(rawTags: any): ITag[] | undefined {
    if (!Array.isArray(rawTags)) {
        return undefined;
    }

    const tags: ITag[] = [];
    for (const raw of rawTags) {
        if (typeof raw === "string") {
            tags.push({ name: raw });
            continue;
        }
        if (!raw || typeof raw !== "object") {
            continue;
        }

        const name = raw.tagName || raw.name;
        if (!name) {
            continue;
        }

        tags.push({
            name,
            count: raw.count !== undefined ? raw.count : raw.post_count,
            type: typeof raw.type === "string" ? raw.type : undefined,
            typeId: typeof raw.type === "number" ? raw.type : undefined,
        });
    }

    return tags;
}

function isVideoUrl(url?: string): boolean {
    return !!url && /\.(?:mp4|webm|mov|m4v|avi|mkv)(?:[?#]|$)/i.test(url);
}

function getApiError(json: any): string | undefined {
    if (json && json.error) {
        return String(json.error);
    }
    if (json && json.success === false) {
        return String(json.code || json.message || "Unknown Sankaku API error");
    }
    return undefined;
}

/**
 * Convert a single post from the Sankaku API to Grabber's image format.
 *
 * Some posts (restricted/anonymous uploads) have no media URLs at all.
 * They cannot be displayed or downloaded, so they are skipped.
 */
function buildImageFromJson(raw: any): IImage | undefined {
    if (!raw || typeof raw !== "object") {
        return undefined;
    }

    const id = raw.id !== undefined && raw.id !== null ? String(raw.id) : "";
    const author = raw.author && typeof raw.author === "object" ? (raw.author.name || raw.author.display_name) : raw.author;
    const authorId = raw.author && typeof raw.author === "object" ? raw.author.id : undefined;
    const createdAt = raw.created_at && typeof raw.created_at === "object" ? raw.created_at.s : raw.created_at;
    const tags = parseTags(raw.tags);
    let previewUrl = raw.preview_url || undefined;
    if (!previewUrl || isVideoUrl(previewUrl)) {
        previewUrl = raw.sample_url && !isVideoUrl(raw.sample_url) ? raw.sample_url : undefined;
    }

    const img: IImage = {
        id: id || undefined,
        identity: id ? { id } : undefined,
        md5: raw.md5,
        rating: raw.rating,
        status: raw.status,
        author,
        author_id: authorId,
        created_at: createdAt !== undefined && createdAt !== null ? String(createdAt) : undefined,
        score: raw.total_score,
        parent_id: raw.parent_id !== undefined && raw.parent_id !== null ? raw.parent_id : undefined,
        has_children: raw.has_children,
        has_note: raw.has_notes,
        has_comments: raw.has_comments,
        source: typeof raw.source === "string" && raw.source !== "" && raw.source !== "removed" ? raw.source : undefined,
        file_url: raw.file_url || undefined,
        width: raw.width,
        height: raw.height,
        file_size: raw.file_size,
        ext: raw.file_ext || undefined,
        sample_url: raw.sample_url || undefined,
        sample_width: raw.sample_width,
        sample_height: raw.sample_height,
        sample_file_size: raw.sample_file_size,
        preview_url: previewUrl,
        preview_width: raw.preview_width,
        preview_height: raw.preview_height,
        preview_file_size: raw.preview_file_size,
        tags,
    };

    // At least one media URL is required to display or download the post
    if (!img.file_url && !img.sample_url && !img.preview_url) {
        return undefined;
    }

    // Fill missing media URLs with the best available version
    if (!img.file_url) {
        img.file_url = img.sample_url || img.preview_url;
    }
    if (!img.sample_url) {
        img.sample_url = img.file_url;
    }
    const tokens: { [key: string]: any } = {};
    if (raw.fav_count !== undefined && raw.fav_count !== null) {
        tokens["fav_count"] = raw.fav_count;
    }
    if (raw.vote_count !== undefined && raw.vote_count !== null) {
        tokens["vote_count"] = raw.vote_count;
    }
    if (raw.total_tags !== undefined && raw.total_tags !== null) {
        tokens["total_tags"] = raw.total_tags;
    }
    if (Object.keys(tokens).length > 0) {
        img.tokens = tokens;
    }

    return img;
}

function parseSearchJson(src: string): IParsedSearch | IError {
    let json: any;
    try {
        json = JSON.parse(src);
    } catch (e: any) {
        return { error: "Invalid JSON response from Sankaku: " + src.substring(0, 200) };
    }

    const error = getApiError(json);
    if (error) {
        return { error };
    }

    const data = Array.isArray(json) ? json : (json && Array.isArray(json.data) ? json.data : []);
    const images: IImage[] = [];
    for (const raw of data) {
        const img = buildImageFromJson(raw);
        if (img) {
            images.push(img);
        }
    }

    // The API refuses to serve pages beyond the 50th, so stop pagination there.
    // Leave the page count unknown for empty results so "next" stays disabled.
    return images.length > 0 ? { images, pageCount: 50 } : { images };
}

function parseDetailsJson(src: string): IImage {
    let json: any;
    try {
        json = JSON.parse(src);
    } catch (e: any) {
        throw new Error("Invalid JSON response from Sankaku: " + src.substring(0, 200));
    }

    const error = getApiError(json);
    if (error) {
        throw new Error(error);
    }

    let data = json && json.data !== undefined ? json.data : json;
    if (Array.isArray(data)) {
        data = data[0];
    }

    const img = buildImageFromJson(data);
    if (!img) {
        throw new Error("No image data found in the Sankaku details response");
    }

    return img;
}

function parseTagsJson(src: string): IParsedTags | IError {
    let json: any;
    try {
        json = JSON.parse(src);
    } catch (e: any) {
        return { error: "Invalid JSON response from Sankaku: " + src.substring(0, 200) };
    }

    const error = getApiError(json);
    if (error) {
        return { error };
    }

    const data = Array.isArray(json) ? json : (json && Array.isArray(json.data) ? json.data : []);
    const tags: ITag[] = [];
    for (const raw of data) {
        if (!raw || typeof raw !== "object") {
            continue;
        }

        const name = raw.tagName || raw.name;
        if (!name) {
            continue;
        }

        tags.push({
            name,
            count: raw.post_count !== undefined ? raw.post_count : raw.count,
            type: typeof raw.type === "string" ? raw.type : undefined,
            typeId: typeof raw.type === "number" ? raw.type : undefined,
        });
    }

    return { tags };
}

export const source: ISource = {
    name: "Sankaku",
    modifiers: ["rating:safe", "rating:questionable", "rating:explicit", "user:", "fav:", "fastfav:", "md5:", "source:", "id:", "width:", "height:", "score:", "mpixels:", "filesize:", "date:", "gentags:", "arttags:", "chartags:", "copytags:", "approver:", "parent:", "sub:", "order:id", "order:id_desc", "order:score", "order:score_asc", "order:mpixels", "order:mpixels_asc", "order:filesize", "order:landscape", "order:portrait", "order:favcount", "order:rank", "order:change", "order:change_desc", "order:date", "order:popularity", "order:quality", "order:random", "order:recently_favorited", "order:recently_voted", "parent:none", "unlocked:rating"],
    tagFormat: {
        case: "lower",
        wordSeparator: "_",
    },
    searchFormat: {
        and: " ",
        or: {
            separator: " ",
            prefix: "~",
        },
        parenthesis: false,
        precedence: "or",
    },
    auth: {
        oauth2: {
            type: "oauth2",
            authType: "password_json",
            tokenUrl: "https://sankakuapi.com/auth/token",
        },
        oauth2_idol: {
            type: "oauth2",
            authType: "password_json",
            tokenUrl: "https://i.sankakuapi.com/auth/token",
        },
    },
    apis: {
        json: {
            name: "JSON",
            auth: [],
            maxLimit: 100,
            search: {
                parseErrors: true,
                url: (query: ISearchQuery, opts: IUrlOptions): IRequest | IError => {
                    if (query.page > 50) {
                        return { error: "Sankaku only allows browsing the first 50 pages." };
                    }

                    const search = buildSearch(query.search);
                    let url = getApiUrl(opts.baseUrl) + "/v2/posts?lang=en&page=" + query.page + "&limit=" + opts.limit;
                    if (search) {
                        url += "&tags=" + encodeURIComponent(search);
                    }

                    return {
                        url,
                        headers: {
                            Accept: "application/vnd.sankaku.api+json;v=2",
                        },
                    };
                },
                parse: parseSearchJson,
            },
            details: {
                fullResults: true,
                url: (id: string, md5: string, opts: IUrlDetailsOptions, identity?: IImageIdentity): IRequest => {
                    const postId = identity && identity.id !== undefined ? String(identity.id) : id;

                    return {
                        url: getApiUrl(opts.baseUrl) + "/posts/" + encodeURIComponent(postId),
                        headers: {
                            Accept: "application/vnd.sankaku.api+json;v=2",
                        },
                    };
                },
                parse: parseDetailsJson,
            },
            tags: {
                url: (query: ITagsQuery, opts: IUrlOptions): IRequest => {
                    const order = query.order || "count";

                    return {
                        url: getApiUrl(opts.baseUrl) + "/tags?lang=en&limit=" + opts.limit + "&page=" + query.page + "&order=" + encodeURIComponent(order),
                        headers: {
                            Accept: "application/vnd.sankaku.api+json;v=2",
                        },
                    };
                },
                parse: parseTagsJson,
            },
            check: {
                url: (): string => "/",
                parse: (src: string): boolean => src.indexOf("Sankaku") !== -1,
            },
            // Tag types are static and loaded from the per-site "tag-types.txt" files
            tagTypes: false,
        },
    },
};
