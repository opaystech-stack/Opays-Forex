from app.nlu import parse_sale_command, words_to_number


class TestWordsToNumber:
    def test_units(self):
        assert words_to_number("trois") == 3
        assert words_to_number("zéro") == 0

    def test_compound_tens(self):
        assert words_to_number("vingt-cinq") == 25
        assert words_to_number("trente") == 30
        assert words_to_number("cinquante") == 50

    def test_hundreds(self):
        assert words_to_number("cent vingt") == 120
        assert words_to_number("deux cents") == 200

    def test_invalid(self):
        assert words_to_number("bonjour") is None
        assert words_to_number("") is None


class TestParseSaleCommand:
    def test_full_command(self):
        r = parse_sale_command(
            "J'ai vendu trois robes rouges à vingt-cinq dollars chacune"
        )
        assert r is not None
        assert r["action"] == "vente"
        assert r["quantity"] == 3
        assert r["unit_price_minor"] == 2500
        assert r["currency"] == "USD"
        assert "robes rouges" in r["product"]
        assert "chacune" not in r["product"]

    def test_short_command(self):
        r = parse_sale_command("Vendu deux robes à trente dollars")
        assert r is not None
        assert r["quantity"] == 2
        assert r["unit_price_minor"] == 3000

    def test_currency_cdf(self):
        r = parse_sale_command("Vendu cinq pagnes à cent vingt francs")
        assert r is not None
        assert r["quantity"] == 5
        assert r["unit_price_minor"] == 12000
        assert r["currency"] == "CDF"

    def test_garbage_returns_none(self):
        assert parse_sale_command("") is None
