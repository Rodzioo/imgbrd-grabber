import { source } from "./model";

describe("Sankaku", () => {
    it("encodes multi-tag searches as a single query parameter", () => {
        const request = source.apis.json.search.url(
            { search: "tag_one tag_two", page: 1 },
            { baseUrl: "https://chan.sankakucomplex.com", loggedIn: false, page: 1, limit: 20 },
            undefined,
        );

        if (typeof request === "string") {
            expect(request).toContain("tags=tag_one%20tag_two");
        } else if ("error" in request) {
            throw new Error(request.error);
        } else {
            expect(request.url).toContain("tags=tag_one%20tag_two");
        }
    });

    it("keeps the compact AVIF preview URL", () => {
        const response = JSON.stringify([{
            id: "post-id",
            preview_url: "https://v.sankakucomplex.com/preview/post.avif?token=preview",
            sample_url: "https://v.sankakucomplex.com/sample/post.webp?token=sample",
            file_url: "https://s.sankakucomplex.com/post.png",
        }]);

        const parsed = source.apis.json.search.parse(response, 200) as IParsedSearch;

        expect(parsed.images[0].preview_url).toBe("https://v.sankakucomplex.com/preview/post.avif?token=preview");
    });

    it("keeps a supported preview URL unchanged", () => {
        const previewUrl = "https://v.sankakucomplex.com/preview/post.jpg";
        const response = JSON.stringify([{
            id: "post-id",
            preview_url: previewUrl,
            sample_url: "https://v.sankakucomplex.com/sample/post.jpg",
            file_url: "https://s.sankakucomplex.com/post.jpg",
        }]);

        const parsed = source.apis.json.search.parse(response, 200) as IParsedSearch;

        expect(parsed.images[0].preview_url).toBe(previewUrl);
    });

    it("uses an image sample instead of a video URL for the thumbnail", () => {
        const sampleUrl = "https://v.sankakucomplex.com/sample/post.webp?token=sample";
        const response = JSON.stringify([{
            id: "video-post",
            preview_url: "https://s.sankakucomplex.com/o/post.mp4?token=preview",
            sample_url: sampleUrl,
            file_url: "https://s.sankakucomplex.com/o/post.mp4?token=file",
        }]);

        const parsed = source.apis.json.search.parse(response, 200) as IParsedSearch;

        expect(parsed.images[0].preview_url).toBe(sampleUrl);
    });

    it("does not use a video file as a thumbnail when no image preview exists", () => {
        const videoUrl = "https://s.sankakucomplex.com/o/post.mp4?token=file";
        const response = JSON.stringify([{
            id: "video-post",
            preview_url: videoUrl,
            file_url: videoUrl,
        }]);

        const parsed = source.apis.json.search.parse(response, 200) as IParsedSearch;

        expect(parsed.images[0].preview_url).toBeUndefined();
    });

    it("reports API errors while loading tags", () => {
        const tagsApi = source.apis.json.tags;
        if (!tagsApi) {
            throw new Error("Sankaku tags API is missing");
        }
        const parsed = tagsApi.parse(
            JSON.stringify({ success: false, code: "rate_limited" }),
            200,
        ) as IError;

        expect(parsed.error).toBe("rate_limited");
    });

    it("reports API errors while loading post details", () => {
        const detailsApi = source.apis.json.details;
        if (!detailsApi) {
            throw new Error("Sankaku details API is missing");
        }
        expect(() => detailsApi.parse(
            JSON.stringify({ success: false, message: "Unauthorized" }),
            200,
        )).toThrow("Unauthorized");
    });
});
