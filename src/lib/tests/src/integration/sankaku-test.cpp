#include <QSharedPointer>
#include <QStringList>
#include "models/image.h"
#include "tags/tag.h"
#include "catch.h"
#include "integration-helpers.h"
#include "source-helpers.h"


TEST_CASE("Sankaku")
{
	SECTION("Json")
	{
		QList<QSharedPointer<Image>> images = getImages("Sankaku", "idol.sankakucomplex.com", "json", "rating:safe", "results.json");

		// Check results
		REQUIRE(images.count() == 20);
		REQUIRE(images[0]->md5() == QString("26d8d649afde8fab74f1cf09607daebb"));
		REQUIRE(images[0]->createdAt() == QDateTime::fromMSecsSinceEpoch(1484391423000));
		REQUIRE(images[1]->md5() == QString("c68c77540ab3813c9bc7c5059f3a0ac2"));
		REQUIRE(images[1]->createdAt() == QDateTime::fromMSecsSinceEpoch(1484391415000));
		REQUIRE(images[2]->md5() == QString("6b154030d5b017b75917d160fc22203a"));
		REQUIRE(images[2]->createdAt() == QDateTime::fromMSecsSinceEpoch(1484391403000));
	}
}
