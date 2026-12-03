import { source } from "./model";

describe("Sankaku", () => {
    it("uses the sample image when the AVIF preview is unsupported", () => {
        const response = JSON.stringify([{
            id: "post-id",
            preview_url: "https://v.sankakucomplex.com/preview/post.avif?token=preview",
            sample_url: "https://v.sankakucomplex.com/sample/post.webp?token=sample",
            file_url: "https://s.sankakucomplex.com/post.png",
        }]);

        const parsed = source.apis.json.search.parse(response, 200) as IParsedSearch;

        expect(parsed.images[0].preview_url).toBe("https://v.sankakucomplex.com/sample/post.webp?token=sample");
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
});
