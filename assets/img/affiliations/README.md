# Institution marks

These images identify the institutions in the homepage's introduction, in the Experience and Education lists on the homepage and About, and in the timeline. Which institution gets which mark is set by `institution_marks` in `_data/profile.yml`.

- `scut.png`: South China University of Technology emblem from the university's [official identity page](https://www.scut.edu.cn/new/9017/list.htm). [Original PNG](https://www.scut.edu.cn/_upload/article/images/16/02/3166fd1b4c8cb0148ec56c04f071/c6faf181-ecc2-4b0b-b05d-1f4c04780ce6.png).
- `hkust-gz.png`: emblem used as the 192px site icon by the [HKUST(GZ) official homepage](https://www.hkust-gz.edu.cn/). [Original PNG](https://material.hkust-gz.edu.cn/wp-content/uploads/2023/04/cropped-favicon-1-1-192x192.png).
- `huawei.svg`: the eight-petal mark of Huawei in its red, `#c7000b`. It was not downloaded. The outline was entered by hand on December 24, 2026, after the one in the public [Simple Icons](https://simpleicons.org/) collection, and checked by eye. It has not been compared with a file from Huawei, so replace it if you have an official one.

The two emblems were downloaded without alteration on 2026-10-13. The pages load the 104px copies in `assets/img/optimized/`, which `scripts/optimize_media.py` makes.

## How they are shown

SVG filters in `_includes/symbols.liquid` fit the marks to the page. The files stay as they are.

| Filter | Where | Effect |
| --- | --- | --- |
| `affiliation-clear` | Light theme | Removes the white around and inside the emblem, so no white box shows on a gray plate. The colors stay. |
| `affiliation-mark` | Dark theme | Draws the mark in the interface's text color. |
| `affiliation-mark-accent`, `affiliation-mark-amber` | Timeline | Draws the mark in the tint of its bar. |

The marks and associated rights belong to their respective owners. They are not covered by this repository's code license. Display here describes the author's affiliations. It does not imply that this personal website is an official website of any of them, or that they endorse it.
